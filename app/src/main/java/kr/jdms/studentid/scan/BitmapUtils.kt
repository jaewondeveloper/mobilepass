package kr.jdms.studentid.scan

import android.graphics.Bitmap
import android.graphics.Matrix
import androidx.camera.core.ImageProxy
import kotlin.math.max

/**
 * CameraX 프레임 → 화면에 보이는 것과 똑같은 방향/영역의 비트맵.
 * (ViewPort를 공유하므로 cropRect = 미리보기에 보이는 영역, rotationDegrees = 세로 보정)
 */
fun ImageProxy.toUprightBitmap(): Bitmap {
    val src = toBitmap()
    val r = cropRect
    val x = r.left.coerceIn(0, src.width - 1)
    val y = r.top.coerceIn(0, src.height - 1)
    val w = r.width().coerceIn(1, src.width - x)
    val h = r.height().coerceIn(1, src.height - y)
    val m = Matrix().apply { postRotate(imageInfo.rotationDegrees.toFloat()) }
    val out = Bitmap.createBitmap(src, x, y, w, h, m, true)
    if (out !== src) src.recycle()
    return out
}

/** 가장 긴 변을 maxSide 이하로 줄인 비트맵 (이미 작으면 원본 그대로). 인식 전 다운스케일로 속도를 크게 아낀다. */
fun Bitmap.downscaledTo(maxSide: Int): Bitmap {
    val longest = max(width, height)
    if (longest <= maxSide) return this
    val s = maxSide.toFloat() / longest
    return Bitmap.createScaledBitmap(this, (width * s).toInt().coerceAtLeast(1), (height * s).toInt().coerceAtLeast(1), true)
}

/** 밝기 평균(0~255). 너무 어둡거나 빛이 반사되는지 판단하는 데 쓴다. */
fun Bitmap.meanLuma(samples: Int = 48): Float {
    val stepX = max(1, width / samples)
    val stepY = max(1, height / samples)
    var sum = 0.0
    var n = 0
    var y = 0
    while (y < height) {
        var x = 0
        while (x < width) {
            val p = getPixel(x, y)
            sum += 0.299 * ((p shr 16) and 0xFF) + 0.587 * ((p shr 8) and 0xFF) + 0.114 * (p and 0xFF)
            n++
            x += stepX
        }
        y += stepY
    }
    return if (n == 0) 0f else (sum / n).toFloat()
}
