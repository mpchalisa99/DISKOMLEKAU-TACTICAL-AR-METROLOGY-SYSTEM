package mil.tni.au.diskomlek.arruler

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.PointF
import android.graphics.RectF
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.View
import kotlin.math.hypot

/**
 * Hardware-accelerated 60 FPS native Canvas overlay rendering tactical etched
 * millimeter/centimeter ruler lines, corner brackets, and real-world 3D callouts
 * directly above the ARCore GLSurfaceView.
 */
class ARCoreOverlayView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    data class NativeTick(
        val xNorm: Float,
        val yNorm: Float,
        val nx: Float,
        val ny: Float,
        val cmValue: Int,
        val isMajor: Boolean
    )

    data class NativeMeasuredObject(
        val trackingId: Int,
        val label: String,
        val confidence: Float,
        val locked: Boolean,
        val widthCm: Float,
        val heightCm: Float,
        val depthCm: Float,
        val distanceCm: Float,
        val surfaceAreaCm2: Float,
        val cornersNorm: List<PointF>, // [TL, TR, BR, BL]
        val widthTicks: List<NativeTick>,
        val heightTicks: List<NativeTick>
    )

    data class NativeManualSpan(
        val pointANorm: PointF?,
        val pointBNorm: PointF?,
        val distanceCm: Float?,
        val ticks: List<NativeTick>
    )

    private var objects: List<NativeMeasuredObject> = emptyList()
    private var manualSpan: NativeManualSpan? = null
    private var unit: String = "CM"
    private var pitchDeg: Float = 0f
    private var rollDeg: Float = 0f
    private var surfaceAligned: Boolean = false
    private var isFrozen: Boolean = false

    private val cyanColor = Color.parseColor("#00F0FF")
    private val greenColor = Color.parseColor("#00FF66")
    private val amberColor = Color.parseColor("#FFB000")
    private val obsidianCardBg = Color.parseColor("#D9090D16")

    private val edgeCyanPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = cyanColor
        strokeWidth = 3f
        style = Paint.Style.STROKE
    }

    private val edgeGlowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.argb(75, 0, 240, 255)
        strokeWidth = 8f
        style = Paint.Style.STROKE
    }

    private val bracketGreenPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = greenColor
        strokeWidth = 5f
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.SQUARE
    }

    private val tickMajorPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = amberColor
        strokeWidth = 2.8f
        style = Paint.Style.STROKE
    }

    private val tickMinorPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = cyanColor
        strokeWidth = 1.6f
        style = Paint.Style.STROKE
        alpha = 210
    }

    private val tickTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = amberColor
        textSize = 22f
        typeface = Typeface.MONOSPACE
    }

    private val calloutBgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = obsidianCardBg
        style = Paint.Style.FILL
    }

    private val calloutBorderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = cyanColor
        strokeWidth = 2f
        style = Paint.Style.STROKE
    }

    private val calloutTitlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = amberColor
        textSize = 26f
        typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
    }

    private val calloutMetricPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textSize = 25f
        typeface = Typeface.MONOSPACE
    }

    private val dashedGuidePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.argb(120, 0, 240, 255)
        strokeWidth = 2f
        style = Paint.Style.STROKE
        pathEffect = DashPathEffect(floatArrayOf(10f, 8f), 0f)
    }

    fun updateFrameData(
        newObjects: List<NativeMeasuredObject>,
        newManualSpan: NativeManualSpan?,
        activeUnit: String,
        pitch: Float,
        roll: Float,
        aligned: Boolean,
        frozen: Boolean
    ) {
        objects = newObjects
        manualSpan = newManualSpan
        unit = activeUnit
        pitchDeg = pitch
        rollDeg = roll
        surfaceAligned = aligned
        isFrozen = frozen
        postInvalidateOnAnimation()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return

        // 1. Draw detected multi-object 3D engraved rulers
        for (obj in objects) {
            drawMeasuredObject(canvas, obj, w, h)
        }

        // 2. Draw manual point-to-point 3D span if active
        manualSpan?.let { span ->
            drawManualSpan(canvas, span, w, h)
        }
    }

    private fun drawMeasuredObject(
        canvas: Canvas,
        obj: NativeMeasuredObject,
        w: Float,
        h: Float
    ) {
        if (obj.cornersNorm.size < 4) return
        val pts = obj.cornersNorm.map { PointF(it.x * w, it.y * h) }
        val tl = pts[0]
        val tr = pts[1]
        val br = pts[2]
        val bl = pts[3]

        // Glowing tactical outline + crisp etched edge lines
        for (i in 0 until 4) {
            val a = pts[i]
            val b = pts[(i + 1) % 4]
            canvas.drawLine(a.x, a.y, b.x, b.y, edgeGlowPaint)
            canvas.drawLine(a.x, a.y, b.x, b.y, edgeCyanPaint)
        }

        // Engraved 1 cm & 5 cm ruler ticks along Width & Height edges
        drawTicks(canvas, obj.widthTicks, w, h, true)
        drawTicks(canvas, obj.heightTicks, w, h, false)

        // Phosphor green corner brackets
        val bracketLen = (hypot((tr.x - tl.x).toDouble(), (tr.y - tl.y).toDouble()) * 0.16)
            .toFloat()
            .coerceIn(22f, 54f)
        val pad = 12f
        val minX = minOf(tl.x, bl.x) - pad
        val maxX = maxOf(tr.x, br.x) + pad
        val minY = minOf(tl.y, tr.y) - pad
        val maxY = maxOf(bl.y, br.y) + pad

        val paint = if (obj.locked) bracketGreenPaint else edgeCyanPaint
        // Top-Left
        canvas.drawLine(minX, minY, minX + bracketLen, minY, paint)
        canvas.drawLine(minX, minY, minX, minY + bracketLen, paint)
        // Top-Right
        canvas.drawLine(maxX, minY, maxX - bracketLen, minY, paint)
        canvas.drawLine(maxX, minY, maxX, minY + bracketLen, paint)
        // Bottom-Right
        canvas.drawLine(maxX, maxY, maxX - bracketLen, maxY, paint)
        canvas.drawLine(maxX, maxY, maxX, maxY - bracketLen, paint)
        // Bottom-Left
        canvas.drawLine(minX, maxY, minX + bracketLen, maxY, paint)
        canvas.drawLine(minX, maxY, minX, maxY - bracketLen, paint)

        // Floating dimension telemetry card above top edge
        val title = "[ID-${obj.trackingId}: ${obj.label.uppercase()}]"
        val metrics = "W: ${formatLen(obj.widthCm)} | H: ${formatLen(obj.heightCm)} | D: ${formatLen(obj.distanceCm)}"
        val areaLine = "AREA: ${formatArea(obj.surfaceAreaCm2)}${if (isFrozen) " [FROZEN]" else ""}"

        val boxWidth = maxOf(
            calloutTitlePaint.measureText(title),
            calloutMetricPaint.measureText(metrics),
            calloutMetricPaint.measureText(areaLine)
        ) + 28f
        val boxHeight = 104f

        val boxLeft = ((minX + maxX) / 2f - boxWidth / 2f).coerceIn(16f, w - boxWidth - 16f)
        val boxTop = if (minY - boxHeight - 24f > 120f) {
            minY - boxHeight - 24f
        } else {
            (maxY + 20f).coerceAtMost(h - boxHeight - 160f)
        }

        val rect = RectF(boxLeft, boxTop, boxLeft + boxWidth, boxTop + boxHeight)
        canvas.drawRect(rect, calloutBgPaint)
        canvas.drawRect(rect, calloutBorderPaint)

        // Leader line from callout box to object top midpoint
        canvas.drawLine(
            (boxLeft + boxWidth / 2f),
            if (boxTop < minY) rect.bottom else rect.top,
            (tl.x + tr.x) / 2f,
            if (boxTop < minY) minY else maxY,
            dashedGuidePaint
        )

        canvas.drawText(title, boxLeft + 14f, boxTop + 32f, calloutTitlePaint)
        canvas.drawText(metrics, boxLeft + 14f, boxTop + 64f, calloutMetricPaint)
        canvas.drawText(areaLine, boxLeft + 14f, boxTop + 92f, calloutMetricPaint)
    }

    private fun drawTicks(
        canvas: Canvas,
        ticks: List<NativeTick>,
        w: Float,
        h: Float,
        drawLabels: Boolean
    ) {
        for (tick in ticks) {
            val sx = tick.xNorm * w
            val sy = tick.yNorm * h
            val len = if (tick.isMajor) 18f else 9f
            val ex = sx + tick.nx * len
            val ey = sy + tick.ny * len
            canvas.drawLine(sx, sy, ex, ey, if (tick.isMajor) tickMajorPaint else tickMinorPaint)
            if (drawLabels && tick.isMajor && tick.cmValue > 0) {
                canvas.drawText(
                    "${tick.cmValue}cm",
                    ex + tick.nx * 6f - 18f,
                    ey + tick.ny * 6f + 8f,
                    tickTextPaint
                )
            }
        }
    }

    private fun drawManualSpan(
        canvas: Canvas,
        span: NativeManualSpan,
        w: Float,
        h: Float
    ) {
        val a = span.pointANorm?.let { PointF(it.x * w, it.y * h) }
        val b = span.pointBNorm?.let { PointF(it.x * w, it.y * h) }

        if (a != null) {
            drawAnchorCross(canvas, a)
        }
        if (b != null) {
            drawAnchorCross(canvas, b)
        }
        if (a != null && b != null) {
            canvas.drawLine(a.x, a.y, b.x, b.y, edgeGlowPaint)
            canvas.drawLine(a.x, a.y, b.x, b.y, bracketGreenPaint)
            drawTicks(canvas, span.ticks, w, h, true)

            span.distanceCm?.let { dist ->
                val midX = (a.x + b.x) / 2f
                val midY = (a.y + b.y) / 2f - 36f
                val text = "SPAN: ${formatLen(dist)}"
                val tw = calloutTitlePaint.measureText(text) + 28f
                val rect = RectF(midX - tw / 2f, midY - 34f, midX + tw / 2f, midY + 12f)
                canvas.drawRect(rect, calloutBgPaint)
                canvas.drawRect(rect, bracketGreenPaint)
                canvas.drawText(text, rect.left + 14f, rect.bottom - 12f, calloutTitlePaint)
            }
        }
    }

    private fun drawAnchorCross(canvas: Canvas, pt: PointF) {
        canvas.drawCircle(pt.x, pt.y, 16f, bracketGreenPaint)
        canvas.drawLine(pt.x - 24f, pt.y, pt.x + 24f, pt.y, edgeCyanPaint)
        canvas.drawLine(pt.x, pt.y - 24f, pt.x, pt.y + 24f, edgeCyanPaint)
    }

    private fun formatLen(cm: Float): String {
        return when (unit) {
            "MM" -> "${(cm * 10f).toInt()}mm"
            "M" -> String.format("%.2fm", cm / 100f)
            else -> String.format("%.1fcm", cm)
        }
    }

    private fun formatArea(cm2: Float): String {
        return when (unit) {
            "MM" -> "${(cm2 * 100f).toInt()}mm²"
            "M" -> String.format("%.4fm²", cm2 / 10000f)
            else -> String.format("%.1fcm²", cm2)
        }
    }
}
