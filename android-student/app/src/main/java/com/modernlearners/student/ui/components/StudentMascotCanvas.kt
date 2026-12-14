package com.modernlearners.student.ui.components

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Transparent iOS Animoji-style animated Student Mascot:
 * - No blue box background (pure transparent backdrop matching web prompt #8)
 * - Gentle breathing float & natural eye blink
 * - Covers glasses / peeks aside when typing the 4-digit PIN
 * - Happy sparkle smile when authenticated
 */
@Composable
fun StudentMascotCanvas(
    isPinMode: Boolean,
    isAuthenticated: Boolean = false,
    size: Dp = 112.dp,
    modifier: Modifier = Modifier
) {
    val infinite = rememberInfiniteTransition(label = "mascot")
    val floatY by infinite.animateFloat(
        initialValue = -3f,
        targetValue = 3f,
        animationSpec = infiniteRepeatable(
            animation = tween(2200, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "floatY"
    )
    val eyeScaleY by infinite.animateFloat(
        initialValue = 1f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = keyframes {
                durationMillis = 3600
                1f at 0
                1f at 3200
                0.1f at 3320
                1f at 3440
            }
        ),
        label = "blink"
    )

    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val cx = w / 2f
        val cy = h * 0.54f + floatY

        // Warm Champagne Gold halo (Obsidian & Champagne aesthetic, zero purple)
        drawCircle(
            brush = Brush.radialGradient(
                listOf(Color(0xFFD9BC85).copy(alpha = 0.16f), Color.Transparent),
                center = Offset(cx, cy),
                radius = w * 0.48f
            ),
            radius = w * 0.48f,
            center = Offset(cx, cy)
        )

        // Shoulders (obsidian matte hoodie silhouette)
        drawRoundRect(
            brush = Brush.verticalGradient(listOf(Color(0xFF27272A), Color(0xFF09090B))),
            topLeft = Offset(cx - w * 0.25f, cy + h * 0.22f),
            size = Size(w * 0.50f, h * 0.20f),
            cornerRadius = CornerRadius(w * 0.14f, w * 0.14f)
        )

        // Ears
        val earR = w * 0.055f
        drawCircle(Color(0xFFF3C6A5), radius = earR, center = Offset(cx - w * 0.23f, cy + h * 0.01f))
        drawCircle(Color(0xFFF3C6A5), radius = earR, center = Offset(cx + w * 0.23f, cy + h * 0.01f))

        // Face (warm soft shading)
        drawCircle(
            brush = Brush.radialGradient(
                listOf(Color(0xFFFCE2CD), Color(0xFFEFC19F)),
                center = Offset(cx - w * 0.04f, cy - h * 0.04f),
                radius = w * 0.26f
            ),
            radius = w * 0.22f,
            center = Offset(cx, cy)
        )

        // Hair cap & graduation cap accent
        val hairPath = Path().apply {
            moveTo(cx - w * 0.22f, cy - h * 0.04f)
            cubicTo(cx - w * 0.20f, cy - h * 0.27f, cx + w * 0.20f, cy - h * 0.27f, cx + w * 0.22f, cy - h * 0.04f)
            quadraticTo(cx, cy - h * 0.16f, cx - w * 0.22f, cy - h * 0.04f)
            close()
        }
        drawPath(hairPath, Color(0xFF18181B))

        // Mortarboard tassel accent (gold)
        val capPath = Path().apply {
            moveTo(cx, cy - h * 0.30f)
            lineTo(cx + w * 0.21f, cy - h * 0.22f)
            lineTo(cx, cy - h * 0.15f)
            lineTo(cx - w * 0.21f, cy - h * 0.22f)
            close()
        }
        drawPath(capPath, Color(0xFF09090B))
        drawLine(
            color = Color(0xFFFBBF24),
            start = Offset(cx + w * 0.18f, cy - h * 0.22f),
            end = Offset(cx + w * 0.20f, cy - h * 0.10f),
            strokeWidth = 2.6f,
            cap = StrokeCap.Round
        )

        // Eyes & Glasses
        val eyeOffset = w * 0.08f
        val eyeY = cy - h * 0.01f
        val eyeR = w * 0.028f

        if (isPinMode && !isAuthenticated) {
            // Shy Privacy Mode: closed cute arcs + hands peeking over lower cheeks!
            drawArc(
                color = Color(0xFF1E293B),
                startAngle = 10f,
                sweepAngle = 160f,
                useCenter = false,
                topLeft = Offset(cx - eyeOffset - eyeR, eyeY - eyeR * 0.5f),
                size = Size(eyeR * 2f, eyeR * 1.4f),
                style = Stroke(width = 3f, cap = StrokeCap.Round)
            )
            drawArc(
                color = Color(0xFF1E293B),
                startAngle = 10f,
                sweepAngle = 160f,
                useCenter = false,
                topLeft = Offset(cx + eyeOffset - eyeR, eyeY - eyeR * 0.5f),
                size = Size(eyeR * 2f, eyeR * 1.4f),
                style = Stroke(width = 3f, cap = StrokeCap.Round)
            )
            // Raised hands covering PIN peek
            drawRoundRect(
                color = Color(0xFFF3C6A5),
                topLeft = Offset(cx - w * 0.19f, cy + h * 0.04f),
                size = Size(w * 0.14f, h * 0.12f),
                cornerRadius = CornerRadius(14f, 14f)
            )
            drawRoundRect(
                color = Color(0xFFF3C6A5),
                topLeft = Offset(cx + w * 0.05f, cy + h * 0.04f),
                size = Size(w * 0.14f, h * 0.12f),
                cornerRadius = CornerRadius(14f, 14f)
            )
        } else {
            // Open animated eyes
            drawOval(
                color = Color(0xFF1E293B),
                topLeft = Offset(cx - eyeOffset - eyeR, eyeY - eyeR * eyeScaleY),
                size = Size(eyeR * 2f, eyeR * 2f * eyeScaleY)
            )
            drawOval(
                color = Color(0xFF1E293B),
                topLeft = Offset(cx + eyeOffset - eyeR, eyeY - eyeR * eyeScaleY),
                size = Size(eyeR * 2f, eyeR * 2f * eyeScaleY)
            )
            // Eye catchlights
            drawCircle(Color.White, radius = eyeR * 0.35f, center = Offset(cx - eyeOffset + 2f, eyeY - 2f))
            drawCircle(Color.White, radius = eyeR * 0.35f, center = Offset(cx + eyeOffset + 2f, eyeY - 2f))

            // Smart glasses frames (champagne gold wireframes)
            val glassW = w * 0.115f
            val glassH = h * 0.075f
            drawRoundRect(
                color = Color(0xFFD9BC85),
                topLeft = Offset(cx - eyeOffset - glassW / 2f, eyeY - glassH / 2f),
                size = Size(glassW, glassH),
                cornerRadius = CornerRadius(10f, 10f),
                style = Stroke(width = 2.6f)
            )
            drawRoundRect(
                color = Color(0xFFD9BC85),
                topLeft = Offset(cx + eyeOffset - glassW / 2f, eyeY - glassH / 2f),
                size = Size(glassW, glassH),
                cornerRadius = CornerRadius(10f, 10f),
                style = Stroke(width = 2.6f)
            )
            drawLine(
                color = Color(0xFFD9BC85),
                start = Offset(cx - eyeOffset + glassW / 2f, eyeY),
                end = Offset(cx + eyeOffset - glassW / 2f, eyeY),
                strokeWidth = 2.4f
            )
        }

        // Rosy cheeks + friendly smile
        drawCircle(Color(0xFFF472B6).copy(alpha = 0.25f), radius = w * 0.036f, center = Offset(cx - w * 0.11f, cy + h * 0.06f))
        drawCircle(Color(0xFFF472B6).copy(alpha = 0.25f), radius = w * 0.036f, center = Offset(cx + w * 0.11f, cy + h * 0.06f))

        drawArc(
            color = Color(0xFF9A3412),
            startAngle = 15f,
            sweepAngle = 150f,
            useCenter = false,
            topLeft = Offset(cx - w * 0.055f, cy + h * 0.065f),
            size = Size(w * 0.11f, h * 0.055f),
            style = Stroke(width = 3f, cap = StrokeCap.Round)
        )
    }
}
