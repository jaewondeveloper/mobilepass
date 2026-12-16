package kr.jdms.studentid.ui

import android.view.ViewGroup
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.text.style.TextAlign
import kotlinx.coroutines.delay
import kr.jdms.studentid.R

/** 정사각형 영역이면 정원이 된다 */
private val OvalShape = object : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline =
        Outline.Generic(Path().apply { addOval(Rect(0f, 0f, size.width, size.height)) })
}

/**
 * 스캔 페이지. 웹 버전과 같은 구성: 뒤로가기 머리글 + 안내 문구 + 틀. 틀 바깥은 페이지 배경 그대로이고
 * 카메라는 틀 안쪽에만 보인다. (글자/앞면 단계는 세로 카드 모양, 얼굴 단계는 정원)
 */
@Composable
fun ScanScreen(scan: ScanController, onBack: () -> Unit) {
    val c = LocalColors.current
    val cfg = LocalConfiguration.current
    val oval = scan.step == Step.SELFIE
    // 얼굴 단계는 정원(가로=세로), 카드 단계는 세로로 긴 카드 모양
    val w: Dp = if (oval) minOf(260.dp, (cfg.screenWidthDp * 0.72f).dp) else minOf(270.dp, (cfg.screenWidthDp * 0.72f).dp)
    val h: Dp = if (oval) w else minOf(420.dp, (cfg.screenHeightDp * 0.62f).dp)

    // 단계가 바뀌거나 다시 시작할 때: 페이지 전환/틀 모양 변경이 끝난 뒤에 카메라를 켠다
    LaunchedEffect(scan.step, scan.startTick) {
        delay(350)
        scan.startCamera()
    }
    DisposableEffect(Unit) { onDispose { scan.end() } }
    // 본인 확인 성공: 원이 파란색으로 차고 체크 아이콘이 잠깐 뜬 뒤에 다음 화면으로 넘어간다
    LaunchedEffect(scan.selfieSuccess) {
        if (scan.selfieSuccess) { delay(SELFIE_SUCCESS_HOLD_MS); scan.confirmSelfieSuccess() }
    }

    Column(Modifier.fillMaxSize()) {
        BackHeader(scan.title, onBack)
        Text(
            scan.hint, color = c.textSub, fontSize = 15.fsp, textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth().heightIn(min = 42.dp).padding(start = 16.dp, end = 16.dp, top = 4.dp),
        )
        Box(Modifier.fillMaxWidth().padding(top = 20.dp), contentAlignment = Alignment.TopCenter) {
            val shape: Shape = if (oval) OvalShape else androidx.compose.foundation.shape.RoundedCornerShape(19.dp)
            val borderColor = if (scan.detected) androidx.compose.ui.graphics.Color(0xFF0088FF) else c.textSub
            // 학생증 앞면 단계: 안내선이 사진이 보이는 자리/크기에 맞춰 줄어들거나 움직인다(딱 맞추기 쉽게). 못 찾으면 틀 전체.
            val box = scan.cardPhotoBox.takeIf { scan.step == Step.CARD_FACE }
            val acx by animateFloatAsState(box?.cx ?: 0.5f, tween(120), label = "guideCx")
            val acy by animateFloatAsState(box?.cy ?: 0.5f, tween(120), label = "guideCy")
            val aw by animateFloatAsState(box?.w ?: 1f, tween(120), label = "guideW")
            val ah by animateFloatAsState(box?.h ?: 1f, tween(120), label = "guideH")
            Box(
                Modifier.size(w, h).drawBehind {
                    val stroke = 3.dp.toPx()
                    val inset = stroke / 2f
                    val full = Rect(inset, inset, size.width - inset, size.height - inset)
                    val rect = if (box != null) {
                        val gw = (aw * size.width).coerceAtLeast(stroke * 4)
                        val gh = (ah * size.height).coerceAtLeast(stroke * 4)
                        val gx = acx * size.width
                        val gy = acy * size.height
                        Rect(gx - gw / 2f, gy - gh / 2f, gx + gw / 2f, gy + gh / 2f)
                    } else full
                    if (oval) {
                        val style = if (scan.detected) Stroke(stroke) else Stroke(stroke, pathEffect = PathEffect.dashPathEffect(floatArrayOf(10.dp.toPx(), 8.dp.toPx())))
                        drawOval(borderColor, rect.topLeft, rect.size, style = style)
                    } else {
                        // 학생증 모양: 점선 전체 테두리 대신 네 모서리(둥근 부분 + 거기 이어지는 선 일부)만 표시
                        val cr = (if (box != null) 14.dp.toPx() else 22.dp.toPx()) - inset
                        drawCardCornerFrame(borderColor, rect, cr, 26.dp.toPx(), stroke)
                    }
                }.padding(3.dp),
            ) {
                if (scan.previewVisible) {
                    AndroidView(
                        factory = {
                            scan.previewView.also { (it.parent as? ViewGroup)?.removeView(it) }
                        },
                        modifier = Modifier.fillMaxSize().clip(shape),
                        onRelease = { (it.parent as? ViewGroup)?.removeView(it) },
                    )
                }
                if (oval) {
                    // 얼굴을 돌리라고 안내하는 동안: 고개가 돌아간 방향으로 파란 화살표를 잠깐씩 깜빡여 보여 준다
                    // (거의 정면일 때는 어느 쪽인지 아직 몰라 두 화살표가 서로를 가리키게 보여 준다)
                    val turnHint = stringResource(R.string.face_self_turn)
                    val showTurn = scan.hint == turnHint && !scan.selfieSuccess
                    val turnMode = when {
                        scan.faceYaw > TURN_FRONT_DEG -> TurnArrowMode.RIGHT
                        scan.faceYaw < -TURN_FRONT_DEG -> TurnArrowMode.LEFT
                        else -> TurnArrowMode.BOTH
                    }
                    val pulse = rememberInfiniteTransition(label = "turnPulse")
                    val turnAlpha by pulse.animateFloat(
                        initialValue = 0.12f,
                        targetValue = 1f,
                        animationSpec = infiniteRepeatable(tween(700, easing = FastOutSlowInEasing), RepeatMode.Reverse),
                        label = "turnAlpha",
                    )
                    val successFill by animateFloatAsState(if (scan.selfieSuccess) 1f else 0f, tween(260), label = "successFill")
                    Canvas(Modifier.fillMaxSize()) {
                        if (showTurn) drawTurnArrows(turnAlpha, turnMode)
                        if (successFill > 0f) drawSelfieSuccess(successFill)
                    }
                }
            }
        }
    }
}

/**
 * 학생증 스캔 안내선: 테두리 전체가 아니라 네 모서리만 — 둥근 모서리 부분과 거기서 양옆으로
 * 이어지는 선을 일부만 그리고, 각 변의 가운데는 비워 둔다(카메라 조준선 느낌).
 */
internal fun DrawScope.drawCardCornerFrame(color: Color, rect: Rect, cornerRadius: Float, segLenWanted: Float, stroke: Float) {
    val l = rect.left; val t = rect.top; val r = rect.right; val b = rect.bottom
    val cr = cornerRadius.coerceAtMost(minOf(rect.width, rect.height) / 2f)
    val seg = segLenWanted.coerceIn(0f, minOf(rect.width / 2f - cr, rect.height / 2f - cr).coerceAtLeast(0f))
    val path = Path().apply {
        // 왼쪽 위
        moveTo(l, t + cr + seg)
        lineTo(l, t + cr)
        arcTo(Rect(l, t, l + 2 * cr, t + 2 * cr), 180f, 90f, false)
        lineTo(l + cr + seg, t)
        // 오른쪽 위
        moveTo(r - cr - seg, t)
        lineTo(r - cr, t)
        arcTo(Rect(r - 2 * cr, t, r, t + 2 * cr), 270f, 90f, false)
        lineTo(r, t + cr + seg)
        // 오른쪽 아래
        moveTo(r, b - cr - seg)
        lineTo(r, b - cr)
        arcTo(Rect(r - 2 * cr, b - 2 * cr, r, b), 0f, 90f, false)
        lineTo(r - cr - seg, b)
        // 왼쪽 아래
        moveTo(l + cr + seg, b)
        lineTo(l + cr, b)
        arcTo(Rect(l, b - 2 * cr, l + 2 * cr, b), 90f, 90f, false)
        lineTo(l, b - cr - seg)
    }
    drawPath(path, color, style = Stroke(stroke, cap = StrokeCap.Round))
}

private const val SELFIE_SUCCESS_HOLD_MS = 700L
/** 이 각도(도) 안쪽이면 거의 정면으로 보고, 아직 어느 쪽으로 돌릴지 모르니 화살표 2개를 다 보여 준다 */
private const val TURN_FRONT_DEG = 6f

internal enum class TurnArrowMode { BOTH, LEFT, RIGHT }

/**
 * 고개를 돌리라는 안내: 특수기호/이미지 없이 직접 그린 파란 화살표. 화살촉은 세모(채운 도형)가 아니라
 * 막대 3개(일자 축 + 꺾인 막대 2개)로 그린다.
 * 정면(BOTH)이면 원 가운데를 향해 서로를 가리키는 화살표 2개, 이미 한쪽으로 돌아갔으면(LEFT/RIGHT)
 * 그 방향을 가리키는 화살표 1개만 보여 준다.
 */
internal fun DrawScope.drawTurnArrows(alpha: Float, mode: TurnArrowMode) {
    val blue = Color(0xFF0088FF)
    val cy = size.height / 2f
    val cx = size.width / 2f
    val stroke = size.minDimension * 0.045f
    val headLen = size.minDimension * 0.095f
    val headHalfWidth = size.minDimension * 0.07f
    val gap = size.minDimension * 0.055f
    val tailInset = size.minDimension * 0.18f
    val singleReach = size.minDimension * 0.17f

    fun arrow(tailX: Float, headX: Float) {
        val dir = if (headX >= tailX) 1f else -1f
        val shaftEnd = headX - dir * headLen
        // 막대 1: 일자 축
        drawLine(blue, Offset(tailX, cy), Offset(headX, cy), strokeWidth = stroke, alpha = alpha, cap = StrokeCap.Round)
        val tip = Offset(headX, cy)
        // 막대 2, 3: 화살촉(세모 대신 꺾인 막대 2개)
        drawLine(blue, tip, Offset(shaftEnd, cy - headHalfWidth), strokeWidth = stroke, alpha = alpha, cap = StrokeCap.Round)
        drawLine(blue, tip, Offset(shaftEnd, cy + headHalfWidth), strokeWidth = stroke, alpha = alpha, cap = StrokeCap.Round)
    }
    when (mode) {
        TurnArrowMode.BOTH -> {
            arrow(tailInset, cx - gap)                 // 왼쪽: 가운데(오른쪽)를 가리킴
            arrow(size.width - tailInset, cx + gap)    // 오른쪽: 가운데(왼쪽)를 가리킴
        }
        TurnArrowMode.RIGHT -> arrow(cx - singleReach, cx + singleReach)   // 오른쪽을 가리키는 화살표 1개
        TurnArrowMode.LEFT -> arrow(cx + singleReach, cx - singleReach)    // 왼쪽을 가리키는 화살표 1개
    }
}

/** 본인 확인 완료: 원이 파란색으로 차면서 체크 아이콘(직접 그림)이 잠깐 뜬다 */
internal fun DrawScope.drawSelfieSuccess(progress: Float) {
    val blue = Color(0xFF0088FF)
    drawOval(blue, alpha = (progress * 0.92f).coerceIn(0f, 1f))
    val checkAlpha = ((progress - 0.35f) / 0.65f).coerceIn(0f, 1f)
    if (checkAlpha <= 0f) return
    val w = size.width
    val h = size.height
    val path = Path().apply {
        moveTo(w * 0.27f, h * 0.52f)
        lineTo(w * 0.43f, h * 0.68f)
        lineTo(w * 0.74f, h * 0.33f)
    }
    drawPath(
        path, Color.White, alpha = checkAlpha,
        style = Stroke(width = size.minDimension * 0.075f, cap = StrokeCap.Round, join = StrokeJoin.Round),
    )
}
