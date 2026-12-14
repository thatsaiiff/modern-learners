package com.modernlearners.student.ui.components

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

private data class FolioCardSpec(
    val tag: String,
    val title: String,
    val xFrac: Float,
    val yFrac: Float,
    val baseAngle: Float,
    val bg: Color,
    val ink: Color,
    val accent: Color
)

private val FOLIO_CARDS = listOf(
    FolioCardSpec("DALAL CHEM", "Atomic Bohr", 0.16f, 0.25f, -11f, Color(0xFFFAF7F0), Color(0xFF181715), Color(0xFFEA580C)),
    FolioCardSpec("DALAL CHEM", "Valency & Eqs", 0.84f, 0.24f, 12f, Color(0xFFFEFCE8), Color(0xFF181715), Color(0xFFB45309)),
    FolioCardSpec("JAVA OOP", "class Student { }", 0.86f, 0.74f, -8f, Color(0xFF191A1F), Color(0xFFF4F0E8), Color(0xFFD9BC85)),
    FolioCardSpec("COMPUTER", "Binary Trees", 0.15f, 0.75f, 10f, Color(0xFF222329), Color(0xFFF4F0E8), Color(0xFFD9BC85)),
    FolioCardSpec("PHYSICS", "Heat & Waves", 0.50f, 0.14f, -4f, Color(0xFFFAF8F3), Color(0xFF181715), Color(0xFF52525B)),
    FolioCardSpec("MINDORA", "Plane Figures", 0.50f, 0.86f, 5f, Color(0xFFF4EFE6), Color(0xFF181715), Color(0xFF9A7228))
)

/**
 * 60 FPS interactive floating Mindora textbooks + articulated Champagne serpent
 * with eyes and food treats, matching the live Hero Drop web stage.
 */
@Composable
fun LandingFolioCanvas(
    isDark: Boolean,
    modifier: Modifier = Modifier
) {
    val measurer = rememberTextMeasurer()
    val inf = rememberInfiniteTransition(label = "landing_folio_motion")
    val phase by inf.animateFloat(
        initialValue = 0f,
        targetValue = (2f * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 12000, easing = LinearEasing)
        ),
        label = "phase"
    )

    var pointerOffset by remember { mutableStateOf<Offset?>(null) }
    var gustStrength by remember { mutableFloatStateOf(0f) }

    LaunchedEffect(gustStrength) {
        if (gustStrength > 0.01f) {
            kotlinx.coroutines.delay(16)
            gustStrength = (gustStrength * 0.90f).let { if (it < 0.01f) 0f else it }
        }
    }

    Canvas(
        modifier = modifier
            .fillMaxSize()
            .pointerInput(Unit) {
                detectTapGestures { pos ->
                    pointerOffset = pos
                    gustStrength = 1.0f
                }
            }
            .pointerInput(Unit) {
                detectDragGestures(
                    onDrag = { change, _ ->
                        pointerOffset = change.position
                        gustStrength = 0.75f
                    },
                    onDragEnd = { pointerOffset = null },
                    onDragCancel = { pointerOffset = null }
                )
            }
    ) {
        val w = size.width
        val h = size.height

        // Food dots along figure-eight path
        val foodPts = listOf(Offset(w * 0.30f, h * 0.42f), Offset(w * 0.71f, h * 0.56f))
        foodPts.forEachIndexed { idx, fp ->
            val bob = sin(phase * 2f + idx * 1.4f) * 3.5f
            val c = if (idx == 0) Color(0xFFFB7185) else Color(0xFF4ADE80)
            drawCircle(color = c.copy(alpha = 0.25f), radius = 9f, center = Offset(fp.x, fp.y + bob))
            drawCircle(color = c, radius = 4.6f, center = Offset(fp.x, fp.y + bob))
        }

        // Articulated Champagne Gold serpent gliding behind sheets
        val snakePath = Path()
        val segments = 22
        val snakeHeadX = w * (0.5f + 0.35f * cos(phase * 1.0f))
        val snakeHeadY = h * (0.5f + 0.28f * sin(phase * 2.0f))
        val prevT = phase - 0.10f
        val prevX = w * (0.5f + 0.35f * cos(prevT * 1.0f))
        val prevY = h * (0.5f + 0.28f * sin(prevT * 2.0f))
        val headDeg = (atan2((snakeHeadY - prevY).toDouble(), (snakeHeadX - prevX).toDouble()) * 180.0 / PI).toFloat()

        for (i in 0..segments) {
            val t = phase - i * 0.13f
            val sx = w * (0.5f + 0.35f * cos(t * 1.0f))
            val sy = h * (0.5f + 0.28f * sin(t * 2.0f))
            if (i == 0) snakePath.moveTo(sx, sy) else snakePath.lineTo(sx, sy)
        }
        val snakeColor = if (isDark) Color(0xFFD9BC85) else Color(0xFF181715)
        drawPath(
            path = snakePath,
            color = snakeColor.copy(alpha = if (isDark) 0.28f else 0.18f),
            style = Stroke(width = 6f, cap = StrokeCap.Round)
        )
        // Oriented sculptural snake head with bright eyes
        rotate(degrees = headDeg, pivot = Offset(snakeHeadX, snakeHeadY)) {
            drawOval(
                color = snakeColor,
                topLeft = Offset(snakeHeadX - 8f, snakeHeadY - 6f),
                size = Size(16f, 12f)
            )
            drawCircle(
                color = if (isDark) Color(0xFF101114) else Color(0xFFF4F0E8),
                radius = 1.7f,
                center = Offset(snakeHeadX + 2.5f, snakeHeadY - 2.6f)
            )
            drawCircle(
                color = if (isDark) Color(0xFF101114) else Color(0xFFF4F0E8),
                radius = 1.7f,
                center = Offset(snakeHeadX + 2.5f, snakeHeadY + 2.6f)
            )
        }

        val cardW = (w * 0.25f).coerceIn(78f, 122f)
        val cardH = cardW * 1.24f

        FOLIO_CARDS.forEachIndexed { idx, spec ->
            val bobX = sin(phase + idx * 1.15f) * 8f
            val bobY = cos(phase * 1.1f + idx * 0.9f) * 7f
            var cx = w * spec.xFrac + bobX
            var cy = h * spec.yFrac + bobY

            pointerOffset?.let { ptr ->
                val dx = cx - ptr.x
                val dy = cy - ptr.y
                val dist = hypot(dx, dy).coerceAtLeast(1f)
                val radius = w * 0.42f
                if (dist < radius) {
                    val push = ((radius - dist) / radius) * (36f + gustStrength * 48f)
                    cx += (dx / dist) * push
                    cy += (dy / dist) * push
                }
            }

            val swayAngle = spec.baseAngle + sin(phase + idx) * 3.2f

            rotate(degrees = swayAngle, pivot = Offset(cx, cy)) {
                val topLeft = Offset(cx - cardW / 2f, cy - cardH / 2f)
                drawRoundRect(
                    color = Color.Black.copy(alpha = if (isDark) 0.45f else 0.14f),
                    topLeft = Offset(topLeft.x, topLeft.y + 6f),
                    size = Size(cardW, cardH),
                    cornerRadius = CornerRadius(12f, 12f)
                )
                drawRoundRect(
                    color = spec.bg,
                    topLeft = topLeft,
                    size = Size(cardW, cardH),
                    cornerRadius = CornerRadius(12f, 12f)
                )
                drawRoundRect(
                    color = spec.ink.copy(alpha = 0.14f),
                    topLeft = topLeft,
                    size = Size(cardW, cardH),
                    cornerRadius = CornerRadius(12f, 12f),
                    style = Stroke(width = 1.4f)
                )
                drawRoundRect(
                    color = spec.accent,
                    topLeft = topLeft,
                    size = Size(cardW, 5.5f),
                    cornerRadius = CornerRadius(4f, 4f)
                )

                val tagLayout = measurer.measure(
                    text = spec.tag,
                    style = TextStyle(
                        color = spec.accent,
                        fontSize = 7.5.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold
                    )
                )
                drawText(tagLayout, topLeft = Offset(topLeft.x + 8f, topLeft.y + 11f))

                val titleLayout = measurer.measure(
                    text = spec.title,
                    style = TextStyle(
                        color = spec.ink,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                )
                drawText(titleLayout, topLeft = Offset(topLeft.x + 8f, topLeft.y + 23f))

                val dcx = cx
                val dcy = topLeft.y + cardH * 0.68f
                when (idx) {
                    0 -> {
                        drawCircle(spec.accent.copy(alpha = 0.7f), radius = cardW * 0.22f, center = Offset(dcx, dcy), style = Stroke(1.5f))
                        drawCircle(spec.ink.copy(alpha = 0.5f), radius = cardW * 0.12f, center = Offset(dcx, dcy), style = Stroke(1.2f))
                        drawCircle(spec.accent, radius = 4f, center = Offset(dcx, dcy))
                    }
                    2 -> {
                        repeat(3) { r ->
                            drawLine(
                                color = if (r == 1) spec.accent else spec.ink.copy(alpha = 0.45f),
                                start = Offset(topLeft.x + 12f, dcy - 10f + r * 9f),
                                end = Offset(topLeft.x + cardW - (16f + r * 12f), dcy - 10f + r * 9f),
                                strokeWidth = 2.5f,
                                cap = StrokeCap.Round
                            )
                        }
                    }
                    else -> {
                        repeat(2) { r ->
                            drawLine(
                                color = spec.ink.copy(alpha = 0.35f),
                                start = Offset(topLeft.x + 10f, dcy - 6f + r * 10f),
                                end = Offset(topLeft.x + cardW - 14f, dcy - 6f + r * 10f),
                                strokeWidth = 2.2f,
                                cap = StrokeCap.Round
                            )
                        }
                    }
                }
            }
        }
    }
}
