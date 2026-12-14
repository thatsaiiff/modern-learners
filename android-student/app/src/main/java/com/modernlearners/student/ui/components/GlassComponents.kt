package com.modernlearners.student.ui.components

import androidx.compose.animation.core.*
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.ui.theme.LocalGlassPalette

@Composable
fun CosmicBackground(modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) {
    val p = LocalGlassPalette.current
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(p.canvasTop, p.canvasBottom, p.canvasTop)
                )
            )
    ) {
        // Quiet Luxury Obsidian & Warm Champagne subtle radial depth
        Box(
            modifier = Modifier
                .size(340.dp)
                .offset(x = (-80).dp, y = (-60).dp)
                .skiaBackdropBlur(65f)
                .background(
                    Brush.radialGradient(
                        listOf(Color(0xFFD9BC85).copy(alpha = if (p.isDark) 0.11f else 0.12f), Color.Transparent)
                    ),
                    shape = CircleShape
                )
        )
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .size(300.dp)
                .offset(x = 80.dp, y = 75.dp)
                .skiaBackdropBlur(65f)
                .background(
                    Brush.radialGradient(
                        listOf(
                            (if (p.isDark) Color(0xFFF4F0E8) else Color(0xFF9A7228))
                                .copy(alpha = if (p.isDark) 0.06f else 0.08f),
                            Color.Transparent
                        )
                    ),
                    shape = CircleShape
                )
        )
        content()
    }
}

/**
 * Vector interlocking Mindora Weave mark matching the live Mindora web & animated 3D emblem.
 */
@Composable
fun MindoraWeaveMark(
    size: Dp = 32.dp,
    primaryColor: Color = Color(0xFFF4F0E8),
    accentColor: Color = Color(0xFFD9BC85),
    animateSheen: Boolean = false
) {
    val inf = rememberInfiniteTransition(label = "weave_breathe")
    val pulse by if (animateSheen) {
        inf.animateFloat(
            initialValue = 0.96f,
            targetValue = 1.04f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 2200, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Reverse
            ),
            label = "pulse"
        )
    } else {
        remember { mutableFloatStateOf(1f) }
    }

    Canvas(
        modifier = Modifier
            .size(size)
            .scale(pulse)
    ) {
        val sx = this.size.width / 64f
        val sy = this.size.height / 64f
        val strokeW = 6.2f * minOf(sx, sy)

        val p1 = Path().apply {
            moveTo(30f * sx, 10f * sy)
            cubicTo(18.5f * sx, 9.2f * sy, 10f * sx, 17.5f * sy, 11.2f * sx, 28.5f * sy)
            cubicTo(12.1f * sx, 36.2f * sy, 20.6f * sx, 39.2f * sy, 28.2f * sx, 44.8f * sy)
        }
        val p2 = Path().apply {
            moveTo(25.5f * sx, 24.5f * sy)
            cubicTo(31.5f * sx, 14f * sy, 40f * sx, 9.5f * sy, 48.2f * sx, 12.8f * sy)
            cubicTo(55.4f * sx, 15.8f * sy, 55.8f * sx, 25.5f * sy, 52f * sx, 31.8f * sy)
        }
        val p3 = Path().apply {
            moveTo(34f * sx, 19.2f * sy)
            cubicTo(41.6f * sx, 24.8f * sy, 50.1f * sx, 27.8f * sy, 51.2f * sx, 35.5f * sy)
            cubicTo(52.6f * sx, 46.5f * sy, 44.1f * sx, 54.8f * sy, 32.8f * sx, 54f * sy)
        }
        val p4 = Path().apply {
            moveTo(12f * sx, 32.2f * sy)
            cubicTo(8.2f * sx, 38.5f * sy, 8.6f * sx, 48.2f * sy, 15.8f * sx, 51.2f * sy)
            cubicTo(24f * sx, 54.5f * sy, 32.5f * sx, 50f * sy, 38.5f * sx, 39.5f * sy)
        }

        drawPath(p1, color = primaryColor, style = Stroke(width = strokeW, cap = StrokeCap.Round))
        drawPath(p2, color = accentColor, style = Stroke(width = strokeW, cap = StrokeCap.Round))
        drawPath(p3, color = primaryColor, style = Stroke(width = strokeW, cap = StrokeCap.Round))
        drawPath(p4, color = accentColor, style = Stroke(width = strokeW, cap = StrokeCap.Round))
        drawCircle(
            color = accentColor,
            radius = 3.2f * minOf(sx, sy),
            center = Offset(48.5f * sx, 14f * sy)
        )
    }
}

@Composable
fun MlBrandLogo(
    size: Dp = 36.dp,
    showWordmark: Boolean = true,
    subtitle: String? = null,
    modifier: Modifier = Modifier
) {
    val p = LocalGlassPalette.current
    Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically) {
        Box(
            modifier = Modifier
                .size(size)
                .clip(RoundedCornerShape(11.dp))
                .background(
                    Brush.linearGradient(
                        if (p.isDark) listOf(Color(0xFF1F2026), Color(0xFF101114))
                        else listOf(Color(0xFF181715), Color(0xFF0E0E10))
                    )
                )
                .border(
                    1.dp,
                    Color(0xFFD9BC85).copy(alpha = 0.36f),
                    RoundedCornerShape(11.dp)
                ),
            contentAlignment = Alignment.Center
        ) {
            MindoraWeaveMark(
                size = size * 0.68f,
                primaryColor = Color(0xFFF4F0E8),
                accentColor = Color(0xFFD9BC85)
            )
        }
        if (showWordmark) {
            Spacer(modifier = Modifier.width(10.dp))
            Column {
                Text(
                    text = "MINDORA",
                    color = p.inkPrimary,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 14.sp,
                    letterSpacing = 1.6.sp,
                    maxLines = 1
                )
                if (!subtitle.isNullOrBlank()) {
                    Text(
                        text = subtitle,
                        color = p.brandLight,
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
    }
}

@Composable
fun LiquidGlassCard(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 20.dp,
    raised: Boolean = false,
    animateSheen: Boolean = false,
    tintBg: Color? = null,
    tintBorder: Color? = null,
    onClick: (() -> Unit)? = null,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    content: @Composable ColumnScope.() -> Unit
) {
    val p = LocalGlassPalette.current
    val shape = RoundedCornerShape(cornerRadius)
    val bg = tintBg ?: if (raised) p.cardRaised else p.cardSurface

    val baseMod = modifier
        .clip(shape)
        .background(bg)
        .iosLiquidGlassOverlay(
            cornerRadius = cornerRadius,
            isDark = p.isDark,
            raised = raised,
            animateSheen = animateSheen
        )
        .let { m ->
            if (tintBorder != null && cornerRadius > 0.dp) {
                m.border(BorderStroke(1.dp, tintBorder), shape)
            } else m
        }
        .then(if (onClick != null) Modifier.clickable { onClick() } else Modifier)

    Column(
        modifier = baseMod.padding(contentPadding),
        content = content
    )
}

@Composable
fun GlassPillBadge(
    text: String,
    fg: Color,
    bg: Color,
    border: Color,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(999.dp))
            .background(bg)
            .border(1.dp, border, RoundedCornerShape(999.dp))
            .padding(horizontal = 11.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = fg, modifier = Modifier.size(13.dp))
            Spacer(modifier = Modifier.width(5.dp))
        }
        Text(
            text = text,
            color = fg,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.25.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
fun GlassPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    icon: ImageVector? = null,
    containerColor: Color? = null,
    cornerRadius: Dp = 999.dp
) {
    val p = LocalGlassPalette.current
    val fill = containerColor ?: p.brand
    val ink = if (containerColor == null) p.onBrand else Color(0xFFF4F0E8)
    val haptic = LocalHapticFeedback.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.962f else 1f,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMediumLow),
        label = "btn_scale"
    )
    val inf = rememberInfiniteTransition(label = "btn_glint")
    val shimmerShift by inf.animateFloat(
        initialValue = -0.65f,
        targetValue = 1.65f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 3200, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "shimmer"
    )
    val shape = RoundedCornerShape(cornerRadius)

    Button(
        onClick = {
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            onClick()
        },
        enabled = enabled && !loading,
        interactionSource = interaction,
        modifier = modifier
            .heightIn(min = 50.dp)
            .scale(scale)
            .clip(shape)
            .drawWithContent {
                drawContent()
                if (enabled && !loading) {
                    val startX = size.width * shimmerShift
                    drawRect(
                        brush = Brush.linearGradient(
                            colors = listOf(
                                Color.Transparent,
                                Color.White.copy(alpha = if (p.isDark) 0.34f else 0.20f),
                                Color.Transparent
                            ),
                            start = Offset(startX - size.width * 0.25f, 0f),
                            end = Offset(startX + size.width * 0.25f, size.height)
                        )
                    )
                }
            },
        shape = shape,
        colors = ButtonDefaults.buttonColors(
            containerColor = fill,
            contentColor = ink,
            disabledContainerColor = fill.copy(alpha = 0.45f),
            disabledContentColor = ink.copy(alpha = 0.65f)
        ),
        border = BorderStroke(
            1.dp,
            if (p.isDark) Color(0x55FFF4DC) else Color(0x33181715)
        ),
        elevation = ButtonDefaults.buttonElevation(defaultElevation = 5.dp, pressedElevation = 1.dp),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp)
    ) {
        if (loading) {
            CircularProgressIndicator(
                color = ink,
                strokeWidth = 2.dp,
                modifier = Modifier.size(16.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
        } else if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(17.dp))
            Spacer(modifier = Modifier.width(7.dp))
        }
        Text(
            text = text,
            fontWeight = FontWeight.Bold,
            fontSize = 14.5.sp,
            letterSpacing = 0.15.sp,
            maxLines = 1,
            softWrap = false
        )
    }
}

@Composable
fun GlassSecondaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    cornerRadius: Dp = 999.dp
) {
    val p = LocalGlassPalette.current
    val haptic = LocalHapticFeedback.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.968f else 1f,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMediumLow),
        label = "sec_btn_scale"
    )
    val shape = RoundedCornerShape(cornerRadius)

    OutlinedButton(
        onClick = {
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            onClick()
        },
        enabled = enabled,
        interactionSource = interaction,
        modifier = modifier
            .heightIn(min = 48.dp)
            .scale(scale),
        shape = shape,
        border = BorderStroke(1.dp, p.brandBorder),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = p.cardSurface,
            contentColor = p.inkPrimary
        ),
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 11.dp)
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp), tint = p.brandLight)
            Spacer(modifier = Modifier.width(6.dp))
        }
        Text(
            text = text,
            fontWeight = FontWeight.SemiBold,
            fontSize = 13.5.sp,
            maxLines = 1,
            softWrap = false
        )
    }
}

@Composable
fun StatMetricTile(
    label: String,
    value: String,
    accent: Color,
    modifier: Modifier = Modifier,
    subtext: String? = null
) {
    val p = LocalGlassPalette.current
    LiquidGlassCard(
        modifier = modifier,
        cornerRadius = 16.dp,
        raised = true,
        tintBorder = p.cardBorder,
        contentPadding = PaddingValues(12.dp)
    ) {
        Text(
            text = label.uppercase(),
            color = p.inkMuted,
            fontSize = 10.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.8.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = value,
            color = accent,
            fontSize = 21.sp,
            fontWeight = FontWeight.ExtraBold,
            maxLines = 1
        )
        if (!subtext.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(2.dp))
            Text(text = subtext, color = p.inkMuted, fontSize = 11.sp, maxLines = 1)
        }
    }
}
