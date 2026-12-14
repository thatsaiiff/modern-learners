package com.modernlearners.student.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.geometry.Offset
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.data.model.AttendanceResponse
import com.modernlearners.student.data.model.ExamCardItem
import com.modernlearners.student.data.model.StudentExamsResponse
import com.modernlearners.student.data.model.StudentHomeworkMetrics
import com.modernlearners.student.data.model.StudentSession
import com.modernlearners.student.data.model.SyllabusStats
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette

@Composable
fun HomeScreen(
    session: StudentSession,
    exams: StudentExamsResponse?,
    homeworkMetrics: StudentHomeworkMetrics?,
    attendance: AttendanceResponse?,
    syllabusStats: SyllabusStats?,
    isLoading: Boolean,
    onRefresh: () -> Unit,
    onSelfCheckIn: () -> Unit,
    onStartOrResumeExam: (String) -> Unit,
    onOpenResult: (String) -> Unit,
    onGoTab: (String) -> Unit
) {
    val p = LocalGlassPalette.current
    val available = exams?.available.orEmpty()
    val upcoming = exams?.upcoming.orEmpty()
    val completed = exams?.completed.orEmpty()
    val completionRate = syllabusStats?.completionRate?.toFloat() ?: 0f

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            val shape = RoundedCornerShape(28.dp)
            Box(
                Modifier.fillMaxWidth().clip(shape)
                    .background(Brush.linearGradient(listOf(p.cardRaised, p.cardSurface)))
                    .border(1.dp, p.cardBorder, shape)
            ) {
                Canvas(Modifier.matchParentSize()) {
                    val center = Offset(size.width * 1.03f, size.height * 0.20f)
                    for (radius in listOf(68.dp, 85.dp, 104.dp)) {
                        drawCircle(p.inkMuted.copy(alpha = if (p.isDark) 0.14f else 0.10f),
                            radius.toPx(), center, style = Stroke(width = 1.dp.toPx()))
                    }
                }
                Column(Modifier.fillMaxWidth().padding(20.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        GlassPillBadge(
                            text = "LEARNING, REIMAGINED",
                            fg = p.inkMuted,
                            bg = p.cardSurface,
                            border = p.cardBorder
                        )
                        Spacer(Modifier.weight(1f))
                        Text(LocalDate.now().format(DateTimeFormatter.ofPattern("EEE, d MMMM", Locale.ENGLISH)),
                            fontWeight = FontWeight.SemiBold, color = p.inkSecondary, fontSize = 12.sp)
                        IconButton(onClick = onRefresh, enabled = !isLoading) {
                            Icon(Icons.Rounded.Refresh, "Refresh dashboard", tint = p.brandLight)
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    Text("Hi, ${session.name.trim().substringBefore(" ").ifBlank { "learner" }}",
                        color = p.inkPrimary, fontWeight = FontWeight.ExtraBold, fontSize = 34.sp,
                        lineHeight = 38.sp, letterSpacing = (-1.4).sp)
                    Text("Roll ${session.rollNumber}  ·  ${session.studentCode}", color = p.inkSecondary, fontSize = 13.sp)
                    Spacer(Modifier.height(20.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        StatMetricTile("Open", "${available.size}", if (available.isNotEmpty()) p.dangerFg else p.brandLight, Modifier.weight(1f))
                        StatMetricTile("Upcoming", "${upcoming.size}", p.warningFg, Modifier.weight(1f))
                        StatMetricTile("Done", "${completed.size}", p.successFg, Modifier.weight(1f))
                    }
                }
            }
        }
        item {
            val pendingHw = homeworkMetrics?.pendingCount ?: 0
            val hwRate = (homeworkMetrics?.completionRate ?: 0.0).toInt()
            LiquidGlassCard(
                modifier = Modifier.fillMaxWidth(),
                raised = pendingHw > 0,
                tintBg = if (pendingHw > 0) p.warningBg else p.cardSurface,
                tintBorder = if (pendingHw > 0) p.warningBorder else p.cardBorder,
                onClick = { onGoTab("homework") }
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.MenuBook, contentDescription = null, tint = if (pendingHw > 0) p.warningFg else p.brandLight)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = if (pendingHw > 0) "Complete Your Pending Homework ($pendingHw)" else "Daily Homework & 48h Tasks",
                            color = p.inkPrimary,
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp
                        )
                        Text(
                            text = if (pendingHw > 0) "Tap to submit before the 48-hour window expires" else "Completion rate $hwRate% · Daily Maths & syllabus MCQs",
                            color = p.inkSecondary,
                            fontSize = 12.sp
                        )
                    }
                    GlassPillBadge(
                        text = if (pendingHw > 0) "$pendingHw DUE" else "$hwRate%",
                        fg = if (pendingHw > 0) p.warningFg else p.successFg,
                        bg = if (pendingHw > 0) p.warningBg else p.successBg,
                        border = if (pendingHw > 0) p.warningBorder else p.successBorder
                    )
                }
            }
        }
        item {
            val attData = attendance?.resolvedData
            val todayRec = attData?.todayRecord
            val canCheckIn = todayRec == null && (attData?.selfCheckInAvailable != false)
            LiquidGlassCard(
                modifier = Modifier.fillMaxWidth(),
                tintBg = p.successBg,
                tintBorder = p.successBorder,
                onClick = { onGoTab("attendance") }
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = if (todayRec != null) Icons.Rounded.CheckCircle else Icons.Rounded.HowToReg,
                        contentDescription = null,
                        tint = p.successFg
                    )
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = if (todayRec != null) "Today's Attendance Marked (${todayRec.status})" else "Mark Today's Attendance",
                            color = p.inkPrimary,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp
                        )
                        Text(
                            text = if (todayRec != null) {
                                todayRec.sessionTitle?.takeIf { it.isNotBlank() } ?: "Checked in for today's class"
                            } else {
                                "Tap to mark Present (${attData?.todayKey?.takeIf { it.isNotBlank() } ?: "Daily Check-In"})"
                            },
                            color = p.inkSecondary,
                            fontSize = 12.sp
                        )
                    }
                    if (canCheckIn) {
                        GlassPrimaryButton(
                            text = "Present",
                            icon = Icons.Rounded.HowToReg,
                            loading = isLoading,
                            onClick = onSelfCheckIn,
                            containerColor = p.successFg
                        )
                    } else {
                        GlassPillBadge(
                            text = todayRec?.status ?: "DONE",
                            fg = p.successFg,
                            bg = p.successBg,
                            border = p.successBorder
                        )
                    }
                }
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                LiquidGlassCard(Modifier.weight(1f), onClick = { onGoTab("fees") }) {
                    Icon(Icons.Rounded.AccountBalanceWallet, null, tint = p.brandLight)
                    Spacer(Modifier.height(12.dp))
                    Text("Tuition fees", color = p.inkPrimary, fontWeight = FontWeight.Bold)
                    Text("Pay & get receipts", color = p.inkSecondary, fontSize = 12.sp)
                }
                LiquidGlassCard(Modifier.weight(1f), onClick = { onGoTab("tutor") }) {
                    Icon(Icons.Rounded.AutoAwesome, null, tint = p.infoFg)
                    Spacer(Modifier.height(12.dp))
                    Text("AI tutor", color = p.inkPrimary, fontWeight = FontWeight.Bold)
                    Text("Ask a question", color = p.inkSecondary, fontSize = 12.sp)
                }
            }
        }
        item {
            LiquidGlassCard(Modifier.fillMaxWidth(), onClick = { onGoTab("syllabus") }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Syllabus progress", color = p.inkPrimary, fontWeight = FontWeight.Bold)
                        Text("${syllabusStats?.completedCount ?: 0} of ${syllabusStats?.totalTopics ?: 0} topics completed",
                            color = p.inkSecondary, fontSize = 13.sp)
                    }
                    Text("${completionRate.toInt()}%", color = p.brandLight, fontWeight = FontWeight.Bold, fontSize = 20.sp)
                }
                Spacer(Modifier.height(12.dp))
                LinearProgressIndicator(progress = { completionRate.coerceIn(0f,100f) / 100f },
                    modifier = Modifier.fillMaxWidth(), color = p.brand, trackColor = p.brandBg)
            }
        }

        // Open Examinations
        item {
            Text(
                text = "Open Examinations",
                color = p.inkPrimary,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold
            )
        }

        if (available.isEmpty()) {
            item {
                LiquidGlassCard {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(Icons.Rounded.Schedule, contentDescription = null, tint = p.inkMuted, modifier = Modifier.size(30.dp))
                        Spacer(modifier = Modifier.height(6.dp))
                        Text("No open examinations right now", color = p.inkPrimary, fontWeight = FontWeight.SemiBold)
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            "Build a timed ICSE Practice Paper from your completed syllabus anytime.",
                            color = p.inkMuted,
                            fontSize = 12.sp
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        GlassSecondaryButton(
                            text = "Open Practice Section",
                            icon = Icons.Rounded.ArrowForward,
                            onClick = { onGoTab("practice") }
                        )
                    }
                }
            }
        } else {
            itemsIndexed(available, key = { idx, it -> "avail_${idx}_${it.uniqueKey}" }) { _, exam ->
                ExamCardRow(
                    exam = exam,
                    actionLabel = if (!exam.resolvedActiveAttemptId.isNullOrBlank()) "Resume Test" else "Start Exam",
                    isPrimary = true,
                    onClick = { onStartOrResumeExam(exam.resolvedExamId) }
                )
            }
        }

        if (upcoming.isNotEmpty()) {
            item {
                Text(
                    text = "Upcoming Tests",
                    color = p.inkPrimary,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold
                )
            }
            itemsIndexed(upcoming, key = { idx, it -> "up_${idx}_${it.uniqueKey}" }) { _, exam ->
                ExamCardRow(
                    exam = exam,
                    actionLabel = "Scheduled",
                    isPrimary = false,
                    onClick = {}
                )
            }
        }

        if (completed.isNotEmpty()) {
            item {
                Text(
                    text = "Recently Completed",
                    color = p.inkPrimary,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold
                )
            }
            itemsIndexed(completed.take(5), key = { idx, it -> "done_${idx}_${it.uniqueKey}" }) { _, exam ->
                val resultId = exam.lastResultId
                ExamCardRow(
                    exam = exam,
                    actionLabel = if (!resultId.isNullOrBlank()) "View Result" else "Completed",
                    isPrimary = false,
                    onClick = {
                        resultId?.let { onOpenResult(it) }
                    }
                )
            }
        }
    }
}

@Composable
private fun ExamCardRow(
    exam: ExamCardItem,
    actionLabel: String,
    isPrimary: Boolean,
    onClick: () -> Unit
) {
    val p = LocalGlassPalette.current
    LiquidGlassCard(raised = isPrimary) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            GlassPillBadge(
                text = exam.resolvedSubject,
                fg = p.brandLight,
                bg = p.brandBg,
                border = p.brandBorder
            )
            Text(
                text = "${exam.durationMinutes} mins • ${exam.totalQuestions} Q • ${exam.totalMarks.toInt()} marks",
                color = p.inkMuted,
                fontSize = 11.sp
            )
        }
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = exam.title,
            color = p.inkPrimary,
            fontSize = 16.sp,
            fontWeight = FontWeight.Bold
        )
        if (!exam.chapterName.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(2.dp))
            Text(text = exam.chapterName, color = p.inkSecondary, fontSize = 12.sp)
        }
        Spacer(modifier = Modifier.height(12.dp))
        if (isPrimary) {
            GlassPrimaryButton(
                text = actionLabel,
                icon = Icons.Rounded.PlayArrow,
                onClick = onClick,
                modifier = Modifier.fillMaxWidth()
            )
        } else {
            GlassSecondaryButton(
                text = actionLabel,
                onClick = onClick,
                enabled = !exam.lastResultId.isNullOrBlank(),
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}
