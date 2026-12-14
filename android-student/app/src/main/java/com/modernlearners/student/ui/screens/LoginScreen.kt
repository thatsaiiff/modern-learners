package com.modernlearners.student.ui.screens

import android.content.Intent
import android.media.AudioManager
import android.media.ToneGenerator
import android.net.Uri
import android.content.ActivityNotFoundException
import androidx.activity.compose.BackHandler
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.platform.LocalContext
import com.modernlearners.student.BuildConfig
import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette

private enum class PortalStep { LANDING, ROLL_NUMBER, PIN_ENTRY }

@Composable
fun LoginScreen(
    initialRollNumber: String,
    isDark: Boolean,
    isLoading: Boolean,
    errorMessage: String?,
    onToggleTheme: () -> Unit,
    onLoginSubmit: (rollNumber: String, pin: String) -> Unit,
    onClearError: () -> Unit
) {
    val p = LocalGlassPalette.current
    var step by rememberSaveable { mutableStateOf(PortalStep.LANDING) }
    var rollNumber by rememberSaveable { mutableStateOf(initialRollNumber) }
    var pin by remember { mutableStateOf("") }
    val pinFocus = remember { FocusRequester() }
    val context = LocalContext.current
    var enrollmentError by remember { mutableStateOf(false) }
    var soundEnabled by rememberSaveable { mutableStateOf(true) }
    fun playTapChime() {
        if (!soundEnabled) return
        runCatching {
            val tg = ToneGenerator(AudioManager.STREAM_MUSIC, 25)
            tg.startTone(ToneGenerator.TONE_PROP_BEEP2, 65)
        }
    }
    BackHandler(enabled = step != PortalStep.LANDING && !isLoading) {
        onClearError()
        step = if (step == PortalStep.PIN_ENTRY) PortalStep.ROLL_NUMBER else PortalStep.LANDING
    }

    LaunchedEffect(step) {
        if (step == PortalStep.PIN_ENTRY) {
            pin = ""
            runCatching { pinFocus.requestFocus() }
        }
    }

    CosmicBackground {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 14.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Mindora Hero Drop minimal 3-column header matching live website
            Box(modifier = Modifier.fillMaxWidth()) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .align(Alignment.CenterStart)
                    .clip(CircleShape)
                    .background(p.cardSurface)
                    .border(1.dp, p.cardBorder, CircleShape)
                    .clickable {
                        soundEnabled = !soundEnabled
                        if (soundEnabled) playTapChime()
                    },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (soundEnabled) Icons.Rounded.VolumeUp else Icons.Rounded.VolumeOff,
                    contentDescription = "Toggle chimes",
                    tint = p.inkSecondary
                )
            }

            MlBrandLogo(
                size = 36.dp,
                showWordmark = true,
                modifier = Modifier.align(Alignment.Center)
            )

            Box(
                modifier = Modifier
                    .size(44.dp)
                    .align(Alignment.CenterEnd)
                    .clip(CircleShape)
                    .background(p.cardSurface)
                    .border(1.dp, p.cardBorder, CircleShape)
                    .clickable {
                        playTapChime()
                        onToggleTheme()
                    },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (isDark) Icons.Rounded.LightMode else Icons.Rounded.DarkMode,
                    contentDescription = "Toggle theme",
                    tint = if (isDark) Color(0xFFD9BC85) else p.inkPrimary
                )
            }
        }

            Spacer(modifier = Modifier.height(if (step == PortalStep.LANDING) 36.dp else 20.dp))

            AnimatedContent(
                targetState = step,
                transitionSpec = {
                    (fadeIn(tween(340)) + scaleIn(initialScale = 0.90f, animationSpec = tween(340))) togetherWith
                        (fadeOut(tween(220)) + scaleOut(targetScale = 1.06f, animationSpec = tween(220)))
                },
                label = "portal_teleport"
            ) { currentStep ->
                when (currentStep) {
                    PortalStep.LANDING -> {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            // Hero Drop Curved Obsidian Viewport floating over Champagne Gold Accent Strip
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(28.dp))
                                    .background(Color(0xFFD9BC85))
                                    .border(1.dp, Color(0x52D9BC85), RoundedCornerShape(28.dp))
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(234.dp)
                                        .clip(RoundedCornerShape(bottomStart = 28.dp, bottomEnd = 28.dp))
                                        .background(if (isDark) Color(0xFF08080A) else Color(0xFF101114)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    LandingFolioCanvas(isDark = true, modifier = Modifier.fillMaxSize())
                                    MindoraWeaveMark(
                                        size = 78.dp,
                                        primaryColor = Color(0xFFF4F0E8),
                                        accentColor = Color(0xFFD9BC85),
                                        animateSheen = true
                                    )
                                }
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(34.dp)
                                        .padding(horizontal = 16.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = "MINDORA · LEARNING, REIMAGINED.",
                                        color = Color(0xFF101114),
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        letterSpacing = 1.1.sp
                                    )
                                    Text(
                                        text = "ICSE 6–10",
                                        color = Color(0xFF101114).copy(alpha = 0.78f),
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                            Spacer(Modifier.height(18.dp))
                            Text(
                                text = buildAnnotatedString {
                                    append("Learning, ")
                                    withStyle(
                                        SpanStyle(
                                            color = if (isDark) Color(0xFFE8CD97) else Color(0xFF9A7228),
                                            fontFamily = FontFamily.Serif,
                                            fontStyle = FontStyle.Italic,
                                            fontWeight = FontWeight.Normal
                                        )
                                    ) {
                                        append("Reimagined.")
                                    }
                                },
                                modifier = Modifier.fillMaxWidth(),
                                textAlign = TextAlign.Center,
                                color = p.inkPrimary,
                                fontSize = 36.sp,
                                letterSpacing = (-1.3).sp,
                                lineHeight = 40.sp,
                                fontWeight = FontWeight.ExtraBold
                            )
                            Spacer(Modifier.height(12.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally)
                            ) {
                                GlassPillBadge("48h Homework", p.inkSecondary, p.cardSurface, p.cardBorder)
                                GlassPillBadge("Check-In", p.inkSecondary, p.cardSurface, p.cardBorder)
                                GlassPillBadge("UPI Receipts", p.inkSecondary, p.cardSurface, p.cardBorder)
                            }
                            Spacer(Modifier.height(20.dp))
                            GlassPrimaryButton("Student sign in", onClick = {
                                playTapChime()
                                onClearError()
                                step = PortalStep.ROLL_NUMBER
                            }, modifier = Modifier.fillMaxWidth(), icon = Icons.Rounded.ArrowForward)
                            Spacer(Modifier.height(10.dp))
                            GlassSecondaryButton("Apply for enrollment", onClick = {
                                playTapChime()
                                try {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("${BuildConfig.API_BASE_URL}/enroll")))
                                } catch (_: ActivityNotFoundException) {
                                    enrollmentError = true
                                }
                            }, modifier = Modifier.fillMaxWidth())
                            Spacer(Modifier.height(14.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "Maintained by Saif",
                                    color = p.inkMuted,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Medium
                                )
                                GlassPillBadge(
                                    text = "WhatsApp · 7686 870 870",
                                    fg = p.successFg,
                                    bg = p.successBg,
                                    border = p.successBorder,
                                    icon = Icons.Rounded.Chat,
                                    modifier = Modifier.clickable {
                                        playTapChime()
                                        runCatching {
                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/917686870870")))
                                        }
                                    }
                                )
                            }
                            if (enrollmentError) Text("Open ${BuildConfig.API_BASE_URL}/enroll in a browser to apply.", color = p.dangerFg)
                        }
                    }

                    PortalStep.ROLL_NUMBER -> {
                        LiquidGlassCard(
                            modifier = Modifier.fillMaxWidth(),
                            cornerRadius = 24.dp,
                            raised = true
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                // Back button in transparent liquid glass
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.Start
                                ) {
                                    GlassSecondaryButton(
                                        text = "Back",
                                        icon = Icons.Rounded.ArrowBack,
                                        onClick = {
                                            onClearError()
                                            step = PortalStep.LANDING
                                        }
                                    )
                                }

                                StudentMascotCanvas(isPinMode = false, size = 116.dp)
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = "Enter Roll Number",
                                    color = p.inkPrimary,
                                    fontSize = 20.sp,
                                    fontWeight = FontWeight.Bold
                                )
                                Spacer(modifier = Modifier.height(14.dp))

                                OutlinedTextField(
                                    value = rollNumber,
                                    onValueChange = {
                                        onClearError()
                                        rollNumber = it.uppercase()
                                    },
                                    label = { Text("Roll Number (e.g. 08-2627-001)") },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(
                                        keyboardType = KeyboardType.Text,
                                        imeAction = ImeAction.Next
                                    ),
                                    keyboardActions = KeyboardActions(
                                        onNext = {
                                            if (rollNumber.isNotBlank()) step = PortalStep.PIN_ENTRY
                                        }
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(14.dp),
                                    colors = OutlinedTextFieldDefaults.colors(
                                        focusedBorderColor = p.brand,
                                        unfocusedBorderColor = p.cardBorder,
                                        focusedTextColor = p.inkPrimary,
                                        unfocusedTextColor = p.inkPrimary
                                    )
                                )

                                if (!errorMessage.isNullOrBlank()) {
                                    Spacer(modifier = Modifier.height(10.dp))
                                    GlassPillBadge(
                                        text = errorMessage,
                                        fg = p.dangerFg,
                                        bg = p.dangerBg,
                                        border = p.dangerBorder
                                    )
                                }

                                Spacer(modifier = Modifier.height(18.dp))
                                GlassPrimaryButton(
                                    text = "Continue",
                                    icon = Icons.Rounded.ArrowForward,
                                    enabled = rollNumber.trim().isNotEmpty(),
                                    onClick = { step = PortalStep.PIN_ENTRY },
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }
                    }

                    PortalStep.PIN_ENTRY -> {
                        LiquidGlassCard(
                            modifier = Modifier.fillMaxWidth(),
                            cornerRadius = 24.dp,
                            raised = true
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    GlassSecondaryButton(
                                        text = "Back",
                                        icon = Icons.Rounded.ArrowBack,
                                        onClick = {
                                            onClearError()
                                            step = PortalStep.ROLL_NUMBER
                                        }
                                    )
                                    GlassPillBadge(
                                        text = rollNumber.trim(),
                                        fg = p.brandLight,
                                        bg = p.brandBg,
                                        border = p.brandBorder
                                    )
                                }

                                StudentMascotCanvas(isPinMode = true, size = 116.dp)
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = "4 Digit PIN",
                                    color = p.inkPrimary,
                                    fontSize = 20.sp,
                                    fontWeight = FontWeight.Bold
                                )
                                Spacer(modifier = Modifier.height(18.dp))

                                // Hidden numeric field backing 4 visual glass PIN boxes (auto submits at 4th digit)
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { runCatching { pinFocus.requestFocus() } },
                                    contentAlignment = Alignment.Center
                                ) {
                                    BasicTextField(
                                        value = pin,
                                        onValueChange = { incoming ->
                                            val digits = incoming.filter { it.isDigit() }.take(4)
                                            onClearError()
                                            pin = digits
                                            if (digits.length == 4 && !isLoading) {
                                                onLoginSubmit(rollNumber, digits)
                                            }
                                        },
                                        enabled = !isLoading,
                                        keyboardOptions = KeyboardOptions(
                                            keyboardType = KeyboardType.NumberPassword,
                                            imeAction = ImeAction.Done
                                        ),
                                        modifier = Modifier
                                            .size(1.dp)
                                            .focusRequester(pinFocus)
                                    )

                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        repeat(4) { idx ->
                                            val filled = idx < pin.length
                                            val focused = idx == pin.length
                                            Box(
                                                modifier = Modifier
                                                    .size(width = 56.dp, height = 64.dp)
                                                    .clip(RoundedCornerShape(16.dp))
                                                    .background(p.inputBg)
                                                    .border(
                                                        width = if (focused) 2.dp else 1.dp,
                                                        color = if (focused) p.brand else if (filled) p.brandBorder else p.cardBorder,
                                                        shape = RoundedCornerShape(16.dp)
                                                    ),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Text(
                                                    text = if (filled) "•" else "",
                                                    color = p.inkPrimary,
                                                    fontSize = 26.sp,
                                                    fontWeight = FontWeight.Bold
                                                )
                                            }
                                        }
                                    }
                                }

                                if (isLoading) {
                                    Spacer(modifier = Modifier.height(16.dp))
                                    CircularProgressIndicator(color = p.brand, modifier = Modifier.size(28.dp))
                                }

                                if (!errorMessage.isNullOrBlank()) {
                                    Spacer(modifier = Modifier.height(14.dp))
                                    GlassPillBadge(
                                        text = errorMessage,
                                        fg = p.dangerFg,
                                        bg = p.dangerBg,
                                        border = p.dangerBorder
                                    )
                                }

                                Spacer(modifier = Modifier.height(18.dp))
                                GlassPrimaryButton(
                                    text = "Unlock Workspace",
                                    loading = isLoading,
                                    enabled = pin.length == 4,
                                    onClick = { onLoginSubmit(rollNumber, pin) },
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
