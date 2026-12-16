package kr.jdms.studentid.ui

import android.app.Application
import android.graphics.Bitmap
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import androidx.compose.ui.test.swipeUp
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.test.core.app.ApplicationProvider
import kr.jdms.studentid.CardStore
import kr.jdms.studentid.R
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * 네이티브 화면을 393x852dp(웹 렌더링과 같은 크기)로 그려서 PNG 로 저장한다.
 * 결과는 app/build/screenshots/ 에 쌓이고 CI 가 올려 주므로, 원본 HTML 스크린샷과 나란히 비교할 수 있다.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-mdpi")
class ScreenshotTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    @org.junit.Before fun setUp() { IdTabConfig.liveClock = false }

    private fun state(registered: Boolean): AppState {
        val app = ApplicationProvider.getApplicationContext<Application>()
        val store = CardStore(app)
        if (registered) store.save("홍길동", "S1234567", expiry = "2028-02-28", birth = "2012-02-27") else store.clear()
        return AppState(app, store)
    }

    /** 액티비티의 최상위 View 를 393x852dp 크기로 레이아웃하고 직접 비트맵에 그린다 */
    private fun drawActivityToBitmap(): Bitmap {
        val decor = rule.activity.window.decorView
        val dm = rule.activity.resources.displayMetrics
        val w = dm.widthPixels
        val h = dm.heightPixels
        decor.measure(android.view.View.MeasureSpec.makeMeasureSpec(w, android.view.View.MeasureSpec.EXACTLY), android.view.View.MeasureSpec.makeMeasureSpec(h, android.view.View.MeasureSpec.EXACTLY))
        decor.layout(0, 0, w, h)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        decor.draw(android.graphics.Canvas(bmp))
        return bmp
    }

    private fun shot(name: String, dark: Boolean, registered: Boolean = true, setup: (AppState) -> Unit = {}) {
        val st = state(registered)
        setup(st)
        rule.setContent {
            AppTheme(dark) {
                AppSurface(st, ToastState(), null, 0.dp, 0.dp, openScan = {}, scanScreen = {}, backdropEnabled = false)
            }
        }
        rule.waitForIdle()                          // 시계 갱신 루프는 IdTabConfig.liveClock=false 로 꺼 두었으므로 idle 이 된다
        // captureToImage() 는 Robolectric 에서 PixelCopy 를 기다리다 시간 초과가 나므로, 화면(View)을 비트맵 캔버스에 직접 그린다
        val bmp = drawActivityToBitmap()
        val dir = File("build/screenshots").apply { mkdirs() }
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }

        // 글자 위치/크기를 JSON 으로: 원본 HTML 의 같은 화면 수치(ref/*.json)와 숫자로 비교하기 위함
        val nodes = rule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.Text), useUnmergedTree = true).fetchSemanticsNodes()
        val sb = StringBuilder("{\"texts\":[")
        nodes.forEachIndexed { i, n ->
            val t = n.config.getOrNull(SemanticsProperties.Text)?.joinToString("") { it.text }.orEmpty().replace("\\", "\\\\").replace("\"", "\\\"")
            val b = n.boundsInRoot
            if (i > 0) sb.append(",")
            sb.append("{\"t\":\"$t\",\"x\":${b.left},\"y\":${b.top},\"w\":${b.width},\"h\":${b.height}}")
        }
        sb.append("]}")
        File(dir, "$name.json").writeText(sb.toString())
    }

    private fun savePng(name: String) {
        val bmp = drawActivityToBitmap()
        val dir = File("build/screenshots").apply { mkdirs() }
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    /** 토스트 애니메이션: 가상 시계를 멈추고 원하는 시각(ms)으로 보내 가며 그려서 원본 HTML 의 같은 시각 모습과 비교한다 */
    @Test fun toast_frames() {
        val st = state(true)
        val toast = ToastState()
        rule.mainClock.autoAdvance = false
        rule.setContent { AppTheme(false) { AppSurface(st, toast, null, 0.dp, 0.dp, openScan = {}, scanScreen = {}, backdropEnabled = false) } }
        rule.runOnUiThread { toast.show("등록된 학생증을 삭제했어요") }
        rule.mainClock.advanceTimeByFrame()
        var t = 0
        for (ms in listOf(0, 100, 200, 300, 450, 620, 1000, 2500)) {
            if (ms > t) rule.mainClock.advanceTimeBy((ms - t).toLong())
            t = ms
            savePng("toast-$ms")
        }
    }

    /** 학교 선택 메뉴: 제목을 누른 뒤 열리는 중/열린 뒤 */
    @Test fun school_menu() {
        val st = state(true)
        rule.mainClock.autoAdvance = false
        rule.setContent { AppTheme(false) { AppSurface(st, ToastState(), null, 0.dp, 0.dp, openScan = {}, scanScreen = {}, backdropEnabled = false) } }
        rule.mainClock.advanceTimeBy(100)
        rule.onRoot().performTouchInput { click(androidx.compose.ui.geometry.Offset(70f, 34f)) }
        rule.mainClock.advanceTimeByFrame()
        var t = 0
        for (ms in listOf(60, 500)) {
            rule.mainClock.advanceTimeBy((ms - t).toLong()); t = ms
            savePng("menu-open-$ms")
        }
    }

    @Test fun home_light() = shot("home-light", false) { it.tab = Tab.HOME }
    @Test fun home_dark() = shot("home-dark", true) { it.tab = Tab.HOME }
    // 시작 화면(미등록이면 전체를 가림)을 지나친 뒤의 빈 홈 화면
    @Test fun home_empty_light() = shot("home-empty-light", false, registered = false) { it.tab = Tab.HOME; it.gateDismissed = true }

    /** 미등록 상태로 앱을 열면 보이는 시작 화면 (가운데 '학생증', 맨 아래 파란 '시작하기') */
    @Test fun start_gate_light() = shot("start-gate-light", false, registered = false) { it.tab = Tab.HOME }
    @Test fun start_gate_dark() = shot("start-gate-dark", true, registered = false) { it.tab = Tab.HOME }
    @Test fun card_light() = shot("devices-light", false) { it.tab = Tab.CARD }
    @Test fun card_dark() = shot("devices-dark", true) { it.tab = Tab.CARD }
    @Test fun menu_light() = shot("menu-light", false) { it.tab = Tab.MENU }
    @Test fun menu_dark() = shot("menu-dark", true) { it.tab = Tab.MENU }
    @Test fun settings_light() = shot("settings-light", false) { it.open(Page.SETTINGS) }
    /** 데모 모드일 때만 설정 맨 아래에 '데모 종료' 행이 보인다 */
    @Test fun settings_demo_light() = shot("settings-demo-light", false) { it.demoMode = true; it.open(Page.SETTINGS) }
    @Test fun info_light() = shot("info-light", false) { it.open(Page.INFO) }
    @Test fun privacy_light() = shot("privacy-light", false) { it.open(Page.PRIVACY) }
    @Test fun licenses_light() = shot("licenses-light", false) { it.open(Page.LICENSES) }
    /** 긴 페이지를 위로 밀었을 때 뒤로가기 버튼 뒤에 유리 배경이 생기는지 */
    @Test fun licenses_scrolled() {
        val st = state(true)
        st.open(Page.LICENSES)
        rule.setContent { AppTheme(false) { AppSurface(st, ToastState(), null, 0.dp, 0.dp, openScan = {}, scanScreen = {}, backdropEnabled = false) } }
        rule.waitForIdle()
        rule.onRoot().performTouchInput { swipeUp(startY = 700f, endY = 200f) }
        rule.waitForIdle()
        savePng("licenses-scrolled")
    }

    /** 다크모드에서도 뒤로가기 버튼 유리 배경이 과하지 않은지 확인용 */
    @Test fun licenses_scrolled_dark() {
        val st = state(true)
        st.open(Page.LICENSES)
        rule.setContent { AppTheme(true) { AppSurface(st, ToastState(), null, 0.dp, 0.dp, openScan = {}, scanScreen = {}, backdropEnabled = false) } }
        rule.waitForIdle()
        rule.onRoot().performTouchInput { swipeUp(startY = 700f, endY = 200f) }
        rule.waitForIdle()
        savePng("licenses-scrolled-dark")
    }

    @Test fun home_strip_light() = shot("home-strip-light", false) { it.tab = Tab.HOME; it.stripPreview = "내일 시간표" to listOf("국어", "수학", "영어", "과학", "사회", "체육", "음악").mapIndexed { i, n -> i + 1 to n } }
    @Test fun home_strip_dark() = shot("home-strip-dark", true) { it.tab = Tab.HOME; it.stripPreview = "오늘 시간표" to listOf("국어", "수학", "영어", "과학").mapIndexed { i, n -> i + 1 to n } }

    @Test fun timetable_light() {
        val sample = kr.jdms.studentid.school.Timetable("컴시간", 2, 3, listOf(
            kr.jdms.studentid.school.DayTimetable("20260302", listOf(kr.jdms.studentid.school.Lesson(1, "국어", "김교사"), kr.jdms.studentid.school.Lesson(2, "수학", "이교사"))),
            kr.jdms.studentid.school.DayTimetable("20260303", listOf(kr.jdms.studentid.school.Lesson(1, "영어", "박교사"))),
        ))
        rule.setContent {
            androidx.compose.runtime.CompositionLocalProvider(LocalBackdropEnabled provides false) {
                AppTheme(false) {
                    androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(LightColors.pageBg)) {
                        PageFrame("시간표", {}) { TimetableBody(2, 3, kr.jdms.studentid.school.SchoolRepository.Loaded(sample, false, null), {}, false, {}) }
                    }
                }
            }
        }
        rule.waitForIdle()
        savePng("timetable-light")
    }

    @Test fun settings_dark() = shot("settings-dark", true) { it.open(Page.SETTINGS) }

    // ───────────── 얼굴 확인: 돌리기 화살표 / 완료 체크 (카메라 없이, 원 틀만 흉내) ─────────────

    @Composable
    private fun FaceOverlayPreview(mode: TurnArrowMode, turnAlpha: Float, successProgress: Float) {
        Box(Modifier.size(260.dp).background(Color(0xFF111318), CircleShape)) {
            Canvas(Modifier.fillMaxSize()) {
                if (turnAlpha > 0f) drawTurnArrows(turnAlpha, mode)
                if (successProgress > 0f) drawSelfieSuccess(successProgress)
            }
        }
    }

    private fun faceOverlayShot(name: String, mode: TurnArrowMode = TurnArrowMode.BOTH, turnAlpha: Float = 0f, successProgress: Float = 0f) {
        rule.setContent {
            Box(Modifier.fillMaxSize().background(Color.White), contentAlignment = Alignment.Center) {
                FaceOverlayPreview(mode, turnAlpha, successProgress)
            }
        }
        rule.waitForIdle()
        savePng(name)
    }

    @Test fun face_turn_both() = faceOverlayShot("face-turn-both", mode = TurnArrowMode.BOTH, turnAlpha = 1f)
    @Test fun face_turn_left() = faceOverlayShot("face-turn-left", mode = TurnArrowMode.LEFT, turnAlpha = 1f)
    @Test fun face_turn_right() = faceOverlayShot("face-turn-right", mode = TurnArrowMode.RIGHT, turnAlpha = 1f)
    @Test fun face_success() = faceOverlayShot("face-success", successProgress = 1f)

    // ───────────── 유리 버튼(뒤로가기) 다크/라이트 비교용 (스크롤 제스처 없이 glass=true 로 바로) ─────────────

    private fun glassButtonShot(name: String, dark: Boolean) {
        rule.setContent {
            AppTheme(dark) {
                val c = LocalColors.current
                Box(Modifier.fillMaxSize().background(if (dark) Color(0xFF010102) else Color(0xFFF1F1F3))) {
                    ActionIcon(R.drawable.ic_back, Modifier.align(Alignment.TopStart).offset(24.dp, 24.dp), {}, glass = true)
                }
            }
        }
        rule.waitForIdle()
        savePng(name)
    }

    @Test fun glass_button_dark() = glassButtonShot("glass-button-dark", true)
    @Test fun glass_button_light() = glassButtonShot("glass-button-light", false)

    // ───────────── 학생증 스캔 안내선: 모서리만 표시 (확인용) ─────────────

    @Test fun card_corner_frame() {
        rule.setContent {
            Box(Modifier.fillMaxSize().background(Color(0xFF101014)), contentAlignment = Alignment.Center) {
                Canvas(Modifier.size(270.dp, 420.dp)) {
                    drawCardCornerFrame(Color(0xFF0088FF), androidx.compose.ui.geometry.Rect(1.5f, 1.5f, size.width - 1.5f, size.height - 1.5f), 22.dp.toPx(), 26.dp.toPx(), 3.dp.toPx())
                }
            }
        }
        rule.waitForIdle()
        savePng("card-corner-frame")
    }

    @Test fun school_menu_dark() {
        val st = state(true)
        rule.mainClock.autoAdvance = false
        rule.setContent { AppTheme(true) { AppSurface(st, ToastState(), null, 0.dp, 0.dp, openScan = {}, scanScreen = {}, backdropEnabled = false) } }
        rule.mainClock.advanceTimeBy(100)
        rule.onRoot().performTouchInput { click(androidx.compose.ui.geometry.Offset(70f, 34f)) }
        rule.mainClock.advanceTimeByFrame()
        rule.mainClock.advanceTimeBy(500)
        savePng("menu-open-dark-500")
    }
}
