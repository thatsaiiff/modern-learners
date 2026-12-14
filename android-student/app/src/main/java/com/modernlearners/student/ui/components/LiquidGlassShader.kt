package com.modernlearners.student.ui.components

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import androidx.compose.animation.core.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import org.intellij.lang.annotations.Language

/**
 * Skia AGSL (Android Graphics Shading Language) shader for iOS-style Liquid Glass
 * specular light sweep and edge refraction rim. Runs natively on Skia (API 33+)
 * with graceful vector-gradient fallback on API 26-32.
 */
@Language("AGSL")
private const val LIQUID_GLASS_SHEEN_AGSL = """
    uniform float2 uResolution;
    uniform float uTime;
    uniform float4 uRimColor;
    uniform float4 uGlowColor;

    half4 main(float2 fragCoord) {
        float2 uv = fragCoord / max(uResolution, float2(1.0));
        // Diagonal specular sweep
        float sweep = (uv.x * 0.65 + uv.y * 0.35) - fract(uTime * 0.16) * 2.4 + 0.7;
        float band = exp(-sweep * sweep * 26.0) * 0.22;

        // Top Fresnel specular arc
        float topFresnel = pow(max(0.0, 1.0 - uv.y * 2.2), 2.4) * 0.20;

        // Edge rim luminescence
        float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
        float rim = smoothstep(0.06, 0.0, edgeDist) * 0.24;

        half4 sheen = half4(uRimColor) * half(band + topFresnel);
        half4 glow = half4(uGlowColor) * half(rim);
        return clamp(sheen + glow, half4(0.0), half4(1.0));
    }
"""

fun Modifier.skiaBackdropBlur(radiusPx: Float = 28f): Modifier {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        this.graphicsLayer {
            renderEffect = RenderEffect
                .createBlurEffect(radiusPx, radiusPx, Shader.TileMode.CLAMP)
                .asComposeRenderEffect()
        }
    } else {
        this
    }
}

fun Modifier.iosLiquidGlassOverlay(
    cornerRadius: Dp = 20.dp,
    isDark: Boolean,
    raised: Boolean = false,
    animateSheen: Boolean = false
): Modifier = composed {
    val timePhase by if (animateSheen) {
        val inf = rememberInfiniteTransition(label = "glass_sheen")
        inf.animateFloat(
            initialValue = 0f,
            targetValue = 6.25f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 7200, easing = LinearEasing)
            ),
            label = "phase"
        )
    } else {
        remember { androidx.compose.runtime.mutableFloatStateOf(0.35f) }
    }

    val rimColor = Color.White
    val glowColor = if (isDark) Color(0xFFD9BC85) else Color(0xFF181715)

    this.drawWithCache {
        val rPx = cornerRadius.toPx()
        val cr = CornerRadius(rPx, rPx)

        val glassShader = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && size.width > 1f && size.height > 1f) {
            runCatching {
                val shader = RuntimeShader(LIQUID_GLASS_SHEEN_AGSL)
                shader.setFloatUniform("uResolution", size.width, size.height)
                shader.setFloatUniform(
                    "uRimColor",
                    rimColor.red,
                    rimColor.green,
                    rimColor.blue,
                    if (isDark) 0.30f else 0.48f
                )
                shader.setFloatUniform(
                    "uGlowColor",
                    glowColor.red,
                    glowColor.green,
                    glowColor.blue,
                    if (raised) (if (isDark) 0.28f else 0.16f) else (if (isDark) 0.14f else 0.08f)
                )
                shader
            }.getOrNull()
        } else null

        val agslBrush = glassShader?.let { ShaderBrush(it) }
        val topHighlightBrush = Brush.verticalGradient(
            colors = listOf(
                Color.White.copy(alpha = if (isDark) (if (raised) 0.14f else 0.08f) else 0.55f),
                Color.Transparent
            ),
            startY = 0f,
            endY = size.height * 0.45f
        )

        val borderRimBrush = Brush.linearGradient(
            colors = listOf(
                Color.White.copy(alpha = if (isDark) 0.34f else 0.85f),
                glowColor.copy(alpha = if (isDark) 0.28f else 0.22f),
                Color.White.copy(alpha = if (isDark) 0.10f else 0.45f)
            ),
            start = Offset.Zero,
            end = Offset(size.width, size.height)
        )

        onDrawWithContent {
            if (agslBrush != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                glassShader.setFloatUniform("uTime", timePhase)
                drawRoundRect(brush = agslBrush, cornerRadius = cr)
            } else {
                drawRoundRect(brush = topHighlightBrush, cornerRadius = cr)
            }
            drawContent()
            if (rPx > 0f) {
                drawRoundRect(
                    brush = borderRimBrush,
                    cornerRadius = cr,
                    style = Stroke(width = 1.dp.toPx())
                )
            }
        }
    }
}
