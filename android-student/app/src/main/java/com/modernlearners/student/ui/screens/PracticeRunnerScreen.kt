package com.modernlearners.student.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.data.model.PracticeAttemptPayloadResponse
import com.modernlearners.student.data.model.PracticeResultDetailResponse
import com.modernlearners.student.data.model.SavedAttemptAnswer
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette
import kotlinx.coroutines.delay

@Composable
fun PracticeRunnerScreen(
    payload: PracticeAttemptPayloadResponse,
    isSubmitting: Boolean,
    onSaveAnswer: (questionIndex: Int, selected: List<String>?, text: String?, numeric: Double?) -> Unit,
    onSubmitPractice: () -> Unit
) {
    val p = LocalGlassPalette.current
    val questions = payload.questions
    var currentIndex by remember { mutableIntStateOf(0) }
    var remainingSec by remember(payload.attempt?.id) {
        mutableLongStateOf((payload.attempt?.remainingMs ?: 0L) / 1000L)
    }
    var lockWarningVisible by remember { mutableStateOf(false) }
    var showSubmitConfirm by remember { mutableStateOf(false) }

    val answers = remember(payload.attempt?.id) {
        mutableStateMapOf<Int, SavedAttemptAnswer>().apply {
            payload.answers.forEach { (k, v) -> k.toIntOrNull()?.let { put(it, v) } }
        }
    }

    LaunchedEffect(payload.attempt?.id) {
        while (remainingSec > 0) {
            delay(1000L)
            remainingSec -= 1L
        }
        if (remainingSec <= 0 && !isSubmitting) {
            onSubmitPractice()
        }
    }

    // Strict Focus Mode Lock until submitted (prompt #7)
    BackHandler(enabled = true) {
        lockWarningVisible = true
    }

    val q = questions.getOrNull(currentIndex)
    val qIdx = q?.questionIndex ?: (currentIndex + 1)
    val saved = answers[qIdx]

    CosmicBackground {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
        ) {
            LiquidGlassCard(
                cornerRadius = 0.dp,
                raised = true,
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = payload.paper?.title ?: "Practice Session",
                            color = p.inkPrimary,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                            maxLines = 1
                        )
                        Text(
                            text = "Locked Focus Mode • Q ${currentIndex + 1}/${questions.size}",
                            color = p.warningFg,
                            fontSize = 11.sp
                        )
                    }
                    GlassPillBadge(
                        text = formatCountdown(remainingSec),
                        fg = p.brandLight,
                        bg = p.brandBg,
                        border = p.brandBorder,
                        icon = Icons.Rounded.Lock
                    )
                }
            }

            if (lockWarningVisible) {
                Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                    GlassPillBadge(
                        text = "Practice session locked until completed and submitted.",
                        fg = p.warningFg,
                        bg = p.warningBg,
                        border = p.warningBorder
                    )
                }
            }

            if (q != null) {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .verticalScroll(rememberScrollState())
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    LiquidGlassCard(raised = true) {
                        Text(
                            text = "${q.type.uppercase()} • ${q.marks} Marks",
                            color = p.brandLight,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(q.question.text, color = p.inkPrimary, fontSize = 16.sp, lineHeight = 23.sp)
                    }

                    val t = q.type.lowercase()
                    when {
                        t == "mcq" || t == "single_choice" || t == "true_false" -> {
                            val opts = if (t == "true_false" && q.options.isEmpty()) {
                                listOf(
                                    com.modernlearners.student.data.model.AttemptOption("true", "True"),
                                    com.modernlearners.student.data.model.AttemptOption("false", "False")
                                )
                            } else q.options
                            val sel = saved?.selectedOptions?.firstOrNull()
                            opts.forEach { opt ->
                                val active = sel == opt.id
                                LiquidGlassCard(
                                    cornerRadius = 14.dp,
                                    tintBg = if (active) p.brandBg else p.cardSurface,
                                    tintBorder = if (active) p.brandBorder else p.cardBorder,
                                    onClick = {
                                        answers[qIdx] = SavedAttemptAnswer(selectedOptions = listOf(opt.id))
                                        onSaveAnswer(qIdx, listOf(opt.id), null, null)
                                    }
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        RadioButton(selected = active, onClick = null)
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text(opt.text, color = p.inkPrimary)
                                    }
                                }
                            }
                        }

                        t == "numeric" -> {
                            var numStr by remember(qIdx) { mutableStateOf(saved?.numericAnswer?.toString() ?: "") }
                            OutlinedTextField(
                                value = numStr,
                                onValueChange = { incoming ->
                                    numStr = incoming
                                    val parsed = incoming.toDoubleOrNull()
                                    answers[qIdx] = SavedAttemptAnswer(numericAnswer = parsed)
                                    if (parsed != null) onSaveAnswer(qIdx, null, null, parsed)
                                },
                                label = { Text("Numeric Answer") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                        }

                        else -> {
                            var textVal by remember(qIdx) { mutableStateOf(saved?.answerText ?: "") }
                            LaunchedEffect(qIdx, textVal) {
                                delay(700)
                                if (textVal.isNotEmpty() || saved?.answerText != null) {
                                    onSaveAnswer(qIdx, null, textVal, null)
                                }
                            }
                            OutlinedTextField(
                                value = textVal,
                                onValueChange = { incoming ->
                                    textVal = incoming
                                    answers[qIdx] = SavedAttemptAnswer(answerText = incoming)
                                },
                                label = { Text("Write Answer") },
                                minLines = 4,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                        }
                    }
                }
            }

            LiquidGlassCard(
                cornerRadius = 0.dp,
                raised = true,
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp)
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    GlassSecondaryButton(
                        text = "Previous",
                        enabled = currentIndex > 0,
                        onClick = { if (currentIndex > 0) currentIndex -= 1 },
                        modifier = Modifier.weight(1f)
                    )
                    if (currentIndex < questions.lastIndex) {
                        GlassPrimaryButton(
                            text = "Next",
                            onClick = { currentIndex += 1 },
                            modifier = Modifier.weight(1f)
                        )
                    } else {
                        GlassPrimaryButton(
                            text = "Submit Paper",
                            loading = isSubmitting,
                            containerColor = Color(0xFF10B981),
                            onClick = { showSubmitConfirm = true },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
        }
    }

    if (showSubmitConfirm) {
        AlertDialog(
            onDismissRequest = { showSubmitConfirm = false },
            title = { Text("Submit Practice Paper?") },
            text = { Text("Your practice session will be graded and unlocked cleanly.") },
            confirmButton = {
                GlassPrimaryButton(
                    text = "Submit",
                    onClick = {
                        showSubmitConfirm = false
                        onSubmitPractice()
                    }
                )
            },
            dismissButton = {
                TextButton(onClick = { showSubmitConfirm = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
fun PracticeResultDialog(
    detail: PracticeResultDetailResponse,
    onClose: () -> Unit
) {
    val p = LocalGlassPalette.current
    val r = detail.result
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(detail.paper?.title ?: "Practice Score") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (r != null) {
                    Text(
                        text = "${r.rawMarks} / ${r.maximumMarks} (${r.percentage}%)",
                        color = if (r.passed) p.successFg else p.warningFg,
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 20.sp
                    )
                    Text("Grade ${r.grade} • Correct: ${r.correctCount} • Wrong: ${r.wrongCount}")
                    if (!r.aiTutorFeedback.isNullOrBlank()) {
                        Text(r.aiTutorFeedback, color = p.inkSecondary, fontSize = 12.sp)
                    }
                }
            }
        },
        confirmButton = {
            GlassPrimaryButton(text = "Done", onClick = onClose)
        }
    )
}
