package com.modernlearners.student.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.data.model.ResultDetailData
import com.modernlearners.student.data.model.StudentResultSummary
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette

@Composable
fun ResultsScreen(
    results: List<StudentResultSummary>,
    onOpenDetail: (String) -> Unit,
    onRequestRetake: (examId: String, reason: String) -> Unit
) {
    val p = LocalGlassPalette.current
    var retakeExamId by remember { mutableStateOf<String?>(null) }
    var retakeReason by remember { mutableStateOf("") }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("My Examination Results (${results.size})", color = p.inkPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        }

        if (results.isEmpty()) {
            item {
                LiquidGlassCard {
                    Text("No results published yet. Complete an exam to see instant objective grading and OmniRoute AI subjective review.", color = p.inkMuted)
                }
            }
        } else {
            itemsIndexed(results, key = { idx, r -> "res_${idx}_${r.id}" }) { _, r ->
                LiquidGlassCard(raised = true, onClick = { onOpenDetail(r.id) }) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        GlassPillBadge(
                            text = r.subjectName,
                            fg = p.brandLight,
                            bg = p.brandBg,
                            border = p.brandBorder
                        )
                        GlassPillBadge(
                            text = if (r.passed) "PASSED • ${r.grade}" else "NEEDS WORK • ${r.grade}",
                            fg = if (r.passed) p.successFg else p.warningFg,
                            bg = if (r.passed) p.successBg else p.warningBg,
                            border = if (r.passed) p.successBorder else p.warningBorder
                        )
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(r.examTitle, color = p.inkPrimary, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "Official Marks: ${r.rawMarks} / ${r.maximumMarks} (${r.percentage}%)",
                        color = p.inkSecondary,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 14.sp
                    )
                    if (r.aiDraftRawMarks != null && (r.pendingReviewCount ?: 0) > 0) {
                        Spacer(modifier = Modifier.height(6.dp))
                        GlassPillBadge(
                            text = "Provisional AI Draft: ${r.aiDraftRawMarks} / ${r.maximumMarks} (${r.aiDraftPercentage}%)",
                            fg = p.infoFg,
                            bg = p.infoBg,
                            border = p.infoBorder,
                            icon = Icons.Rounded.AutoAwesome
                        )
                    }
                    Spacer(modifier = Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        GlassPrimaryButton(
                            text = "View AI Breakdown",
                            onClick = { onOpenDetail(r.id) },
                            modifier = Modifier.weight(1f)
                        )
                        GlassSecondaryButton(
                            text = "Retake",
                            onClick = { retakeExamId = r.examId }
                        )
                    }
                }
            }
        }
    }

    retakeExamId?.let { exId ->
        AlertDialog(
            onDismissRequest = { retakeExamId = null },
            title = { Text("Request Re-attempt") },
            text = {
                OutlinedTextField(
                    value = retakeReason,
                    onValueChange = { retakeReason = it },
                    label = { Text("Reason for teacher approval") },
                    minLines = 2
                )
            },
            confirmButton = {
                GlassPrimaryButton(
                    text = "Send Request",
                    enabled = retakeReason.trim().isNotEmpty(),
                    onClick = {
                        onRequestRetake(exId, retakeReason.trim())
                        retakeReason = ""
                        retakeExamId = null
                    }
                )
            },
            dismissButton = {
                TextButton(onClick = { retakeExamId = null }) { Text("Cancel") }
            }
        )
    }
}

@Composable
fun ResultDetailScreen(
    detail: ResultDetailData,
    onBack: () -> Unit
) {
    val p = LocalGlassPalette.current
    val r = detail.result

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
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Rounded.ArrowBack, contentDescription = "Back", tint = p.inkPrimary)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(detail.exam.title, color = p.inkPrimary, fontWeight = FontWeight.Bold, fontSize = 15.sp, maxLines = 1)
                        Text("${detail.exam.subjectName} • Attempt #${r.attemptNumber}", color = p.inkMuted, fontSize = 11.sp)
                    }
                }
            }

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                item {
                    LiquidGlassCard(raised = true) {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            StatMetricTile(
                                label = "Official",
                                value = "${r.rawMarks}/${r.maximumMarks}",
                                accent = p.brandLight,
                                subtext = "${r.percentage}% (${r.grade})",
                                modifier = Modifier.weight(1f)
                            )
                            if (r.aiDraftRawMarks != null) {
                                StatMetricTile(
                                    label = "AI Provisional",
                                    value = "${r.aiDraftRawMarks}/${r.maximumMarks}",
                                    accent = p.infoFg,
                                    subtext = "${r.aiDraftPercentage ?: 0}% (${r.aiCheckedCount} AI)",
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                    }
                }

                itemsIndexed(detail.questions, key = { idx, q -> "rq_${idx}_${q.index}" }) { _, q ->
                    LiquidGlassCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            GlassPillBadge(
                                text = "Q${q.index} • ${(q.type ?: "mcq").uppercase()}",
                                fg = p.brandLight,
                                bg = p.brandBg,
                                border = p.brandBorder
                            )
                            val markLabel = if (q.isSubjective && q.subjectiveStatus == "AI_EVALUATED" && q.aiProposedMarks != null) {
                                "AI: ${q.aiProposedMarks} / ${q.maxMarks}"
                            } else {
                                "${q.marksAwarded} / ${q.maxMarks}"
                            }
                            GlassPillBadge(
                                text = markLabel,
                                fg = if (q.isCorrect || (q.aiProposedMarks ?: 0.0) > 0) p.successFg else p.warningFg,
                                bg = if (q.isCorrect || (q.aiProposedMarks ?: 0.0) > 0) p.successBg else p.warningBg,
                                border = if (q.isCorrect || (q.aiProposedMarks ?: 0.0) > 0) p.successBorder else p.warningBorder
                            )
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(q.questionText, color = p.inkPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium)

                        if (q.selectedAnswer != null) {
                            Spacer(modifier = Modifier.height(6.dp))
                            Text("Your Answer: ${q.selectedAnswer}", color = p.inkSecondary, fontSize = 12.sp)
                        }
                        if (!q.markingCriteria.isNullOrEmpty()) {
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = "Marking Scheme: " + q.markingCriteria.joinToString("; ") { "${it.title} (${it.maxMarks}m)" },
                                color = p.inkMuted,
                                fontSize = 11.sp
                            )
                        }
                        if (!q.aiFeedback.isNullOrBlank()) {
                            Spacer(modifier = Modifier.height(8.dp))
                            LiquidGlassCard(
                                cornerRadius = 12.dp,
                                tintBg = p.infoBg,
                                tintBorder = p.infoBorder,
                                contentPadding = PaddingValues(10.dp)
                            ) {
                                Text("OmniRoute AI Feedback", color = p.infoFg, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                                Spacer(modifier = Modifier.height(2.dp))
                                Text(q.aiFeedback, color = p.inkPrimary, fontSize = 12.sp)
                            }
                        }
                        if (!q.teacherFeedback.isNullOrBlank()) {
                            Spacer(modifier = Modifier.height(6.dp))
                            LiquidGlassCard(
                                cornerRadius = 12.dp,
                                tintBg = p.successBg,
                                tintBorder = p.successBorder,
                                contentPadding = PaddingValues(10.dp)
                            ) {
                                Text("Teacher Note: ${q.teacherFeedback}", color = p.successFg, fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}
