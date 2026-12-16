package kr.jdms.studentid.face

import android.graphics.Bitmap
import android.os.SystemClock
import android.util.Log
import android.util.Size
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.AspectRatio
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCaseGroup
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.view.doOnLayout
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions
import kr.jdms.studentid.R
import kr.jdms.studentid.scan.CardParser
import kr.jdms.studentid.scan.OcrLine
import kr.jdms.studentid.scan.ScanSession
import kr.jdms.studentid.scan.downscaledTo
import kr.jdms.studentid.scan.toUprightBitmap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.abs

/**
 * 얼굴 두 단계를 맡는 스캐너 (화면 없음, 미리보기는 호출한 쪽의 PreviewView).
 *
 *  - CARD   : 후면 카메라로 학생증 앞면의 증명사진을 찾아 '정렬·보정'한 뒤 임베딩을 잠시 메모리에 보관.
 *             가장 선명한 한 장은 등록 사진(배경 제거 없이 자르기만)으로도 남겨 둔다.
 *  - SELFIE : 전면 카메라로 본인 확인 — 정면·눈 뜸·선명한 프레임을 모으고, 실물 확인(고개를 좌우로 움직였는지 +
 *             눈 깜빡임, 둘 다 있어야 통과 — 사진 한 장을 들이대는 위조를 막음)을 거쳐 증명사진과 비교한다.
 *             등록 사진은 학생증 앞면 사진을 잘라낸 것을 쓰고, 셀피는 본인 확인에만 쓴다.
 */
class FaceScanner(
    private val activity: AppCompatActivity,
    private val previewView: PreviewView,
    private val embedder: FaceEmbedder,
    private val listener: Listener,
) {
    enum class Mode { CARD, SELFIE }

    /** matched/score 가 null 이면 얼굴 비교 모델이 없어 비교를 건너뛴 것 */
    class SelfieResult(val matched: Boolean?, val score: Float?, val png: ByteArray?)

    interface Listener {
        fun onState(hint: String, detected: Boolean)
        /** 학생증 앞면 단계에서만: 사진이 지금 틀 안 어디에 얼마나 크게 보이는지 (없으면 null) */
        fun onCardPhotoBox(box: CardPhotoBox?) {}
        /** 셀피 단계에서만: 매 프레임의 고개 좌우 각도(도). 돌리라는 안내일 때 화면에 방향 화살표를 보여주는 데 쓴다 */
        fun onFaceYaw(yawDeg: Float) {}
        fun onCardFace()
        fun onSelfie(result: SelfieResult)
        fun onError(message: String)
    }

    private enum class Phase { IDLE, RUNNING, DONE }

    private class CardSample(val aligned: Bitmap, val sharp: Double)
    private class GoodFrame(val frame: Bitmap, val face: FaceInfo, val score: Double)

    private val worker: ExecutorService = Executors.newSingleThreadExecutor()
    private val cardDetector by lazy { makeFaceDetector(fast = false, minFace = 0.05f, classification = false) }
    private val selfieDetector by lazy { makeFaceDetector(fast = true, minFace = 0.25f, classification = true) }
    private val portrait = PortraitProcessor()
    private val textRecognizer by lazy { TextRecognition.getClient(KoreanTextRecognizerOptions.Builder().build()) }
    private var frontSchoolOk = false      // 앞면 아래쪽 '중동중학교'
    private var frontNameOk = false        // 사진 아래 이름 = 뒷면 이름
    private var lastFrontCheckAt = 0L      // 매 프레임마다 OCR을 돌리면 무거워서(튕김 원인) 간격을 둔다

    @Volatile private var phase = Phase.IDLE
    private var mode = Mode.SELFIE
    private var provider: ProcessCameraProvider? = null
    private var analysis: ImageAnalysis? = null
    private var released = false
    private var lastHint = ""
    private var lastDetected = false

    // CARD 상태
    private val cardSamples = ArrayList<CardSample>()
    private var bestCardFrame: Bitmap? = null      // 등록 사진으로 쓸, 지금까지 가장 선명한 원본 한 장
    private var bestCardFace: FaceInfo? = null
    private var bestCardSharp: Double = -1.0
    // SELFIE 상태
    private val goods = ArrayList<GoodFrame>()
    private val blink = BlinkDetector()
    private var yawMin = Float.POSITIVE_INFINITY    // 실물 확인: 고개를 좌우로 실제 움직였는지(사진/영상 도용 방지 보강)
    private var yawMax = Float.NEGATIVE_INFINITY

    fun start(mode: Mode) {
        if (released) return
        this.mode = mode
        resetUiState()
        worker.execute { resetState() }
        val future = ProcessCameraProvider.getInstance(activity)
        future.addListener({
            try {
                provider = future.get()
                previewView.doOnLayout { bind() }
            } catch (e: Exception) {
                Log.e(TAG, "camera provider", e)
                listener.onError(activity.getString(R.string.err_camera))
            }
        }, ContextCompat.getMainExecutor(activity))
    }

    fun stop() {
        phase = Phase.IDLE
        analysis?.clearAnalyzer()
        analysis = null
        provider?.unbindAll()
        resetUiState()
        if (!worker.isShutdown) worker.execute { resetState() }     // 분석 스레드가 쓰는 목록은 그 스레드에서 정리
    }

    fun release() {
        released = true
        stop()
        worker.shutdownNow()
        runCatching { cardDetector.close() }
        runCatching { selfieDetector.close() }
        runCatching { textRecognizer.close() }
        portrait.close()
    }

    /** 분석 스레드에서만 호출 */
    private fun resetState() {
        cardSamples.forEach { it.aligned.recycle() }
        cardSamples.clear()
        bestCardFrame?.recycle()
        bestCardFrame = null
        bestCardFace = null
        bestCardSharp = -1.0
        goods.forEach { it.frame.recycle() }
        goods.clear()
        blink.reset()
        yawMin = Float.POSITIVE_INFINITY
        yawMax = Float.NEGATIVE_INFINITY
        frontSchoolOk = false
        frontNameOk = false
        lastFrontCheckAt = 0L
    }

    /** 메인 스레드에서만 호출 */
    private fun resetUiState() {
        lastHint = ""
        lastDetected = false
    }

    private fun bind() {
        val provider = provider ?: return
        val viewPort = previewView.viewPort
        if (viewPort == null) {
            listener.onError(activity.getString(R.string.err_camera))
            return
        }
        val ratio43 = AspectRatioStrategy(AspectRatio.RATIO_4_3, AspectRatioStrategy.FALLBACK_RULE_AUTO)
        val preview = Preview.Builder()
            .setResolutionSelector(ResolutionSelector.Builder().setAspectRatioStrategy(ratio43).build())
            .build()
            .also { it.surfaceProvider = previewView.surfaceProvider }
        // 학생증 속 작은 얼굴은 해상도가 필요하고, 셀피는 얼굴이 크므로 낮춰도 된다
        val size = if (mode == Mode.CARD) Size(1920, 1440) else Size(1280, 960)
        val analysis = ImageAnalysis.Builder()
            .setResolutionSelector(
                ResolutionSelector.Builder()
                    .setAspectRatioStrategy(ratio43)
                    .setResolutionStrategy(ResolutionStrategy(size, ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
                    .build(),
            )
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
            .build()
        val group = UseCaseGroup.Builder().addUseCase(preview).addUseCase(analysis).setViewPort(viewPort).build()
        try {
            provider.unbindAll()
            provider.bindToLifecycle(
                activity,
                if (mode == Mode.CARD) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA,
                group,
            )
        } catch (e: Exception) {
            Log.e(TAG, "bind", e)
            listener.onError(activity.getString(R.string.err_camera))
            return
        }
        this.analysis = analysis
        phase = Phase.RUNNING
        startedAt = SystemClock.elapsedRealtime()
        analysis.setAnalyzer(worker) { proxy -> analyze(proxy) }
    }

    private var startedAt = 0L

    private fun analyze(proxy: ImageProxy) {
        try {
            if (phase != Phase.RUNNING) return
            val frame = proxy.toUprightBitmap()
            try {
                if (mode == Mode.CARD) analyzeCard(frame) else analyzeSelfie(frame)
            } finally {
                if (!frame.isRecycled) {
                    // analyzeSelfie 가 보관한 프레임은 복사본이므로 원본은 항상 반환
                    frame.recycle()
                }
            }
        } catch (t: Throwable) {
            Log.w(TAG, "analyze", t)
        } finally {
            proxy.close()
        }
    }

    // ───────────────────────── 학생증 앞면 얼굴 ─────────────────────────

    private fun analyzeCard(frame: Bitmap) {
        val faces = Tasks.await(cardDetector.process(InputImage.fromBitmap(frame, 0)))
        val face = faces.maxByOrNull { it.boundingBox.width() * it.boundingBox.height() }?.toInfo()
        if (face == null) {
            activity.runOnUiThread { if (!released) listener.onCardPhotoBox(null) }
            emit(activity.getString(R.string.face_card_none), false)
            return
        }
        // 안내선을 바로 사진 크기/위치에 맞춰 보여 준다 — 작게 보이면(멀리 있으면) 안내선도 작게 보여 가까이 대라는 걸 바로 알 수 있다
        val photoBox = photoBoxFrom(face.box, frame.width, frame.height)
        activity.runOnUiThread { if (!released) listener.onCardPhotoBox(photoBox) }
        if (face.box.width() < MIN_CARD_FACE_PX) { emit(activity.getString(R.string.face_card_small), false); return }

        // 앞면 확인: 아래쪽 '중동중학교' 와 사진 아래 이름(뒷면 이름과 같아야 함)
        // 매 프레임마다 전체 OCR을 돌리면 너무 무거워 기기가 느려지다 튕기므로, 간격을 두고 작게 줄인 사진으로 돌린다
        val now = SystemClock.elapsedRealtime()
        if (!(frontSchoolOk && frontNameOk) && now - lastFrontCheckAt >= FRONT_CHECK_INTERVAL_MS) {
            lastFrontCheckAt = now
            var small: Bitmap? = null
            val lines = runCatching {
                small = frame.downscaledTo(FRONT_CHECK_MAX_SIDE)
                Tasks.await(textRecognizer.process(InputImage.fromBitmap(small!!, 0))).textBlocks.flatMap { it.lines }
                    .map { OcrLine(it.text) }
            }.getOrDefault(emptyList())
            small?.let { if (it !== frame && !it.isRecycled) it.recycle() }
            if (CardParser.frontHasSchool(lines)) frontSchoolOk = true
            val expected = ScanSession.name
            if (expected != null && CardParser.frontNameMatches(lines, expected)) frontNameOk = true
        }
        if (!frontSchoolOk) { emit(activity.getString(R.string.face_front_school), true); return }
        if (!frontNameOk) { emit(activity.getString(R.string.face_front_name), true); return }

        val aligned = alignFace(frame, face)
        val sharp = sharpnessOf(frame, face.box)
        cardSamples.add(CardSample(aligned, sharp))
        // 등록 사진은 이 원본(학생증에 인쇄된 사진)을 잘라서 쓴다 — 가장 선명한 한 장만 들고 있는다
        if (sharp > bestCardSharp) {
            bestCardFrame?.recycle()
            bestCardFrame = frame.copy(Bitmap.Config.ARGB_8888, false)
            bestCardFace = face
            bestCardSharp = sharp
        }
        emit(activity.getString(R.string.face_card_reading), true)
        if (cardSamples.size < CARD_SAMPLES) return

        phase = Phase.DONE
        // 화질이 낮으니 흐린 프레임은 버리고 선명한 몇 장만 골라 평균 (임베딩은 정렬+보정한 얼굴로)
        val best = cardSamples.sortedByDescending { it.sharp }.take(CARD_USE)
        if (embedder.available) {
            val embs = best.mapNotNull { embedder.embed(enhanceCardFace(it.aligned)) }
            FaceSession.cardEmbedding = if (embs.isNotEmpty()) FaceMath.meanEmbedding(embs) else null
        } else {
            FaceSession.cardEmbedding = null
        }
        cardSamples.forEach { it.aligned.recycle() }
        cardSamples.clear()
        FaceSession.cardPhotoPng = bestCardFrame?.let { f -> bestCardFace?.let { portrait.cropCard(f, it) } }
        bestCardFrame?.recycle()
        bestCardFrame = null
        bestCardFace = null
        bestCardSharp = -1.0
        activity.runOnUiThread { if (!released) { listener.onCardPhotoBox(null); listener.onCardFace() } }
    }

    // ───────────────────────── 셀피 본인 확인 ─────────────────────────

    private fun analyzeSelfie(frame: Bitmap) {
        val faces = Tasks.await(selfieDetector.process(InputImage.fromBitmap(frame, 0)))
        if (faces.isEmpty()) { emit(activity.getString(R.string.face_self_hint), false); return }
        if (faces.size > 1) { emit(activity.getString(R.string.face_self_many), false); return }
        val face = faces[0].toInfo()
        val fw = frame.width.toFloat()
        activity.runOnUiThread { if (!released) listener.onFaceYaw(face.yaw) }

        // 실물 확인(사진/영상 도용 방지): 고개를 좌우로 실제로 움직이는지 — 각도 쪽은 틀 안에 없어도(가운데/크기 검사 전에) 본다
        yawMin = minOf(yawMin, face.yaw)
        yawMax = maxOf(yawMax, face.yaw)
        val turned = (yawMax - yawMin) >= YAW_SWING_DEG

        // 얼굴이 틀 안 가운데에 적당한 크기로
        if (face.box.width() < 0.30f * fw) { emit(activity.getString(R.string.face_self_closer), false); return }
        val cx = face.box.exactCenterX()
        if (abs(cx - fw / 2f) > 0.18f * fw) { emit(activity.getString(R.string.face_self_center), false); return }
        val luma = meanLumaOf(frame, face.box)
        if (luma < LUMA_DARK) { emit(activity.getString(R.string.face_self_dark), false); return }
        if (luma > LUMA_GLARE) { emit(activity.getString(R.string.face_self_glare), false); return }
        if (abs(face.yaw) > MAX_POSE || abs(face.pitch) > MAX_POSE) { emit(activity.getString(R.string.face_self_front), false); return }

        val eyes = face.eyesOpen ?: 1f
        blink.feed(eyes)

        if (eyes >= 0.65f) {
            val sharp = sharpnessOf(frame, face.box)
            val frontal = 1.0 - (abs(face.yaw) + abs(face.pitch)) / 60.0
            keepGood(frame, face, sharp * frontal)
        }

        if (goods.size >= GOOD_NEEDED && blink.blinked && turned) {
            phase = Phase.DONE
            emit(activity.getString(R.string.face_self_working), true)
            finishSelfie()
        } else if (goods.size >= GOOD_NEEDED && !turned) {
            emit(activity.getString(R.string.face_self_turn), true)
        } else if (goods.size >= GOOD_NEEDED) {
            emit(activity.getString(R.string.face_self_blink), true)
        } else {
            emit(activity.getString(R.string.face_self_hold), true)
        }
    }

    private fun keepGood(frame: Bitmap, face: FaceInfo, score: Double) {
        if (goods.size < GOOD_KEEP) {
            goods.add(GoodFrame(frame.copy(Bitmap.Config.ARGB_8888, false), face, score))
        } else {
            val worst = goods.minByOrNull { it.score } ?: return
            if (score > worst.score) {
                goods.remove(worst)
                worst.frame.recycle()
                goods.add(GoodFrame(frame.copy(Bitmap.Config.ARGB_8888, false), face, score))
            }
        }
    }

    private fun finishSelfie() {
        val best = goods.sortedByDescending { it.score }
        var matched: Boolean? = null
        var score: Float? = null
        val card = FaceSession.cardEmbedding
        if (embedder.available && card != null) {
            val embs = best.take(GOOD_KEEP).mapNotNull { g ->
                val a = alignFace(g.frame, g.face)
                val e = embedder.embed(a)
                a.recycle()
                e
            }
            if (embs.isNotEmpty()) {
                val s = FaceMath.cosine(FaceMath.meanEmbedding(embs), card)
                score = s
                matched = MatchPolicy.isMatch(s)
            } else {
                matched = false
            }
        }
        var png: ByteArray? = null
        if (matched != false) {
            // 등록 사진은 학생증에 인쇄된 사진을 잘라 쓴다 — 셀피는 본인 확인에만 쓰고 사진으로는 절대 쓰지 않는다.
            // 자르기에 실패하면(드묾) 셀피로 대신하지 않고 null 로 둔다 → 호출한 쪽이 "다시 시도" 로 안내한다.
            png = FaceSession.cardPhotoPng
            FaceSession.pendingPortrait = png
        }
        goods.forEach { it.frame.recycle() }
        goods.clear()
        FaceSession.cardEmbedding = null          // 비교가 끝났으니 증명사진 특징값은 바로 지운다
        FaceSession.cardPhotoPng = null            // pendingPortrait 로 옮겼으니 비운다
        val result = SelfieResult(matched, score, png)
        activity.runOnUiThread { if (!released) listener.onSelfie(result) }
    }

    private fun emit(hint: String, detected: Boolean) {
        activity.runOnUiThread {
            if (released || phase == Phase.IDLE) return@runOnUiThread
            if (hint == lastHint && detected == lastDetected) return@runOnUiThread
            lastHint = hint
            lastDetected = detected
            listener.onState(hint, detected)
        }
    }

    private companion object {
        const val TAG = "FaceScanner"
        const val MIN_CARD_FACE_PX = 36        // 증명사진 속 얼굴이 이보다 작으면 더 가까이
        const val FRONT_CHECK_INTERVAL_MS = 450L   // 앞면 글자 확인(OCR)은 이 간격으로만 — 매 프레임 돌리면 무거워서 튕김
        const val YAW_SWING_DEG = 16f              // 실물 확인: 이만큼 고개를 좌우로 움직여야(사진/영상 도용 방지 보강)
        const val FRONT_CHECK_MAX_SIDE = 960       // OCR 전 줄이는 크기(변 기준 px)
        const val CARD_SAMPLES = 6             // 앞면에서 모을 프레임 수
        const val CARD_USE = 4                 // 그중 선명한 몇 장만 사용
        const val GOOD_NEEDED = 3              // 셀피: 정면·눈 뜬 선명한 프레임 최소 수
        const val GOOD_KEEP = 4
        const val MAX_POSE = 12f               // 정면 허용 각도(도)
        const val LUMA_DARK = 55f
        const val LUMA_GLARE = 225f
    }
}
