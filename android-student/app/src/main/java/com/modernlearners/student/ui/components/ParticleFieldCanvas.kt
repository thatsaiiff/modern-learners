package com.modernlearners.student.ui.components

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

private data class BrainParticle(
    val x: Float,
    val y: Float,
    val z: Float,
    val size: Float,
    val color: Color,
    val isTriangle: Boolean
)

/**
 * Native 3D-projected neural brain particle field matching the web landing obsidian hero.
 */
@Composable
fun ParticleFieldCanvas(modifier: Modifier = Modifier) {
    val particles = remember {
        val rng = Random(42)
        val colors = listOf(
            Color(0xFFD9BC85),
            Color(0xFFF4F0E8),
            Color(0xFFC5A368),
            Color(0xFFA5A3A1),
            Color(0xFF34D399)
        )
        List(160) { i ->
            val u = rng.nextFloat() * 2f - 1f
            val theta = rng.nextFloat() * 2f * PI.toFloat()
            val hemisphereSplit = if (i % 2 == 0) 0.14f else -0.14f
            val baseR = 0.72f + rng.nextFloat() * 0.28f
            val sinPhi = kotlin.math.sqrt((1f - u * u).coerceAtLeast(0f))
            BrainParticle(
                x = sinPhi * cos(theta + hemisphereSplit) * 1.18f * baseR,
                y = u * 0.85f * baseR,
                z = sinPhi * sin(theta + hemisphereSplit) * baseR,
                size = 2.0f + rng.nextFloat() * 4.2f,
                color = colors[i % colors.size],
                isTriangle = i % 3 == 0
            )
        }
    }

    val transition = rememberInfiniteTransition(label = "brain_spin")
    val angle by transition.animateFloat(
        initialValue = 0f,
        targetValue = (2f * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 18000, easing = LinearEasing)
        ),
        label = "rotation"
    )
    val pulse by transition.animateFloat(
        initialValue = 0.94f,
        targetValue = 1.06f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 3200, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulse"
    )

    Canvas(modifier = modifier.fillMaxSize()) {
        val cx = size.width * 0.5f
        val cy = size.height * 0.34f
        val maxR = size.minDimension * 0.30f * pulse

        val cosAngle = cos(angle)
        val sinAngle = sin(angle)
        for (p in particles) {
            val rotX = p.x * cosAngle - p.z * sinAngle
            val rotZ = p.x * sinAngle + p.z * cosAngle

            val depth = 1.8f / (2.5f - rotZ)
            val sx = cx + rotX * maxR * depth
            val sy = cy + p.y * maxR * depth
            val alpha = ((rotZ + 1.2f) / 2.2f).coerceIn(0.18f, 0.95f)

            if (p.isTriangle) {
                drawCircle(
                    color = p.color.copy(alpha = alpha * 0.85f),
                    radius = p.size * depth,
                    center = Offset(sx, sy),
                    style = Stroke(width = 1.4f)
                )
            } else {
                drawCircle(
                    color = p.color.copy(alpha = alpha),
                    radius = p.size * 0.7f * depth,
                    center = Offset(sx, sy)
                )
            }
        }
    }
}
