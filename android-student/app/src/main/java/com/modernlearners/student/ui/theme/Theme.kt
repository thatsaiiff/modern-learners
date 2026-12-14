package com.modernlearners.student.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.TextFieldColors
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

@Immutable
data class GlassPalette(
    val isDark: Boolean,
    val canvasTop: Color,
    val canvasBottom: Color,
    val cardSurface: Color,
    val cardRaised: Color,
    val cardBorder: Color,
    val cardSpecularTop: Color,
    val inkPrimary: Color,
    val inkSecondary: Color,
    val inkMuted: Color,
    val brand: Color,
    val onBrand: Color,
    val brandLight: Color,
    val brandBg: Color,
    val brandBorder: Color,
    val successFg: Color,
    val successBg: Color,
    val successBorder: Color,
    val warningFg: Color,
    val warningBg: Color,
    val warningBorder: Color,
    val dangerFg: Color,
    val dangerBg: Color,
    val dangerBorder: Color,
    val infoFg: Color,
    val infoBg: Color,
    val infoBorder: Color,
    val inputBg: Color,
    val dialogBg: Color
)

// Mindora Quiet Luxury Obsidian Craft — Matte #101114 / Surface #191A1F / Champagne #D9BC85 / Ivory #F4F0E8
val DarkGlassPalette = GlassPalette(
    isDark = true,
    canvasTop = Color(0xFF0A0B0E),
    canvasBottom = Color(0xFF101114),
    cardSurface = Color(0xE8191A1F),
    cardRaised = Color(0xF5222329),
    cardBorder = Color(0x22F4F0E8),
    cardSpecularTop = Color(0x38D9BC85),
    inkPrimary = Color(0xFFF4F0E8),
    inkSecondary = Color(0xFFD2CEC6),
    inkMuted = Color(0xFFA5A3A1),
    brand = Color(0xFFD9BC85),
    onBrand = Color(0xFF101114),
    brandLight = Color(0xFFE8CD97),
    brandBg = Color(0x22D9BC85),
    brandBorder = Color(0x52D9BC85),
    successFg = Color(0xFF4ADE80),
    successBg = Color(0x2410B981),
    successBorder = Color(0x5234D399),
    warningFg = Color(0xFFE2BA64),
    warningBg = Color(0x22E2BA64),
    warningBorder = Color(0x52E2BA64),
    dangerFg = Color(0xFFFB7185),
    dangerBg = Color(0x2BE11D48),
    dangerBorder = Color(0x5CFB7185),
    infoFg = Color(0xFFF4F0E8),
    infoBg = Color(0x18D9BC85),
    infoBorder = Color(0x33D9BC85),
    inputBg = Color(0xD8141519),
    dialogBg = Color(0xF7191A1F)
)

// Mindora Quiet Luxury Porcelain — Warm Ivory #F5F3EE / Crisp White / Antique Champagne #9A7228 / Obsidian #181715
val LightGlassPalette = GlassPalette(
    isDark = false,
    canvasTop = Color(0xFFF5F3EE),
    canvasBottom = Color(0xFFECE8DF),
    cardSurface = Color(0xEDFFFFFF),
    cardRaised = Color(0xFAFFFEFA),
    cardBorder = Color(0x20181715),
    cardSpecularTop = Color(0xFFFFFFFF),
    inkPrimary = Color(0xFF181715),
    inkSecondary = Color(0xFF46433E),
    inkMuted = Color(0xFF6E6A64),
    brand = Color(0xFF181715),
    onBrand = Color(0xFFF4F0E8),
    brandLight = Color(0xFF9A7228),
    brandBg = Color(0x189A7228),
    brandBorder = Color(0x459A7228),
    successFg = Color(0xFF047857),
    successBg = Color(0x1A10B981),
    successBorder = Color(0x4710B981),
    warningFg = Color(0xFF9A7228),
    warningBg = Color(0x22E2BA64),
    warningBorder = Color(0x529A7228),
    dangerFg = Color(0xFFBE123C),
    dangerBg = Color(0x1AE11D48),
    dangerBorder = Color(0x47E11D48),
    infoFg = Color(0xFF242321),
    infoBg = Color(0x10181715),
    infoBorder = Color(0x28181715),
    inputBg = Color(0xF8FFFFFF),
    dialogBg = Color(0xFCFFFEFA)
)

val LocalGlassPalette = staticCompositionLocalOf { DarkGlassPalette }

@Composable
fun glassOutlinedTextFieldColors(): TextFieldColors {
    val p = LocalGlassPalette.current
    return OutlinedTextFieldDefaults.colors(
        focusedBorderColor = p.brand,
        unfocusedBorderColor = p.cardBorder,
        focusedLabelColor = p.brandLight,
        unfocusedLabelColor = p.inkMuted,
        focusedTextColor = p.inkPrimary,
        unfocusedTextColor = p.inkPrimary,
        cursorColor = p.brand,
        focusedContainerColor = p.inputBg,
        unfocusedContainerColor = p.inputBg
    )
}

@Composable
fun ModernLearnersTheme(
    darkTheme: Boolean = true,
    content: @Composable () -> Unit
) {
    val palette = if (darkTheme) DarkGlassPalette else LightGlassPalette
    val colorScheme = if (darkTheme) {
        darkColorScheme(
            primary = palette.brand,
            onPrimary = palette.onBrand,
            secondary = palette.brandLight,
            background = palette.canvasBottom,
            surface = palette.cardSurface,
            surfaceVariant = palette.cardRaised,
            onBackground = palette.inkPrimary,
            onSurface = palette.inkPrimary,
            onSurfaceVariant = palette.inkSecondary,
            outline = palette.cardBorder,
            error = palette.dangerFg
        )
    } else {
        lightColorScheme(
            primary = palette.brand,
            onPrimary = palette.onBrand,
            secondary = palette.brandLight,
            background = palette.canvasBottom,
            surface = palette.cardSurface,
            surfaceVariant = palette.cardRaised,
            onBackground = palette.inkPrimary,
            onSurface = palette.inkPrimary,
            onSurfaceVariant = palette.inkSecondary,
            outline = palette.cardBorder,
            error = palette.dangerFg
        )
    }

    CompositionLocalProvider(LocalGlassPalette provides palette) {
        MaterialTheme(
            colorScheme = colorScheme,
            content = content
        )
    }
}
