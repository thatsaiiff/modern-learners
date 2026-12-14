package com.modernlearners.student.ui.screens

import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.data.model.HomeworkAssignmentItem
import com.modernlearners.student.data.model.HomeworkOverviewResponse
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette
import com.modernlearners.student.ui.theme.glassOutlinedTextFieldColors
import java.time.Duration
import java.time.Instant

@Composable
fun HomeworkScreen(
    overview: HomeworkOverviewResponse?,
    errorMessage: String?,
    isBusy: Boolean,
    onRefresh: () -> Unit,
    onOpenTutor: () -> Unit,
    onSubmitHomework: (homeworkId: String, answers: Map<String, String>, images: Map<String, String>) -> Unit
) {
    val p = LocalGlassPalette.current
    val context = LocalContext.current
    val metrics = overview?.metrics
    val assignments = overview?.assignments.orEmpty()

    var filterStatus by remember { mutableStateOf("ALL") }
    var selectedHomeworkId by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(assignments) {
        if (selectedHomeworkId == null || assignments.none { it.id == selectedHomeworkId }) {
            selectedHomeworkId = assignments.firstOrNull { it.status == "PENDING" }?.id
                ?: assignments.firstOrNull()?.id
        }
    }

    val filtered = remember(assignments, filterStatus) {
        when (filterStatus) {
            "PENDING", "COMPLETED", "EXPIRED" -> assignments.filter { it.status == filterStatus }
            else -> assignments
        }
    }

    val selectedAssignment = remember(filtered, assignments, selectedHomeworkId) {
        assignments.firstOrNull { it.id == selectedHomeworkId } ?: filtered.firstOrNull()
    }

    val draftAnswers = remember(selectedAssignment?.id) {
        mutableStateMapOf<String, String>().apply {
            selectedAssignment?.answers?.let { putAll(it) }
        }
    }
    val draftImages = remember(selectedAssignment?.id) {
        mutableStateMapOf<String, String>()
    }
    var pendingImageQuestionId by remember { mutableStateOf<String?>(null) }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        val qId = pendingImageQuestionId
        pendingImageQuestionId = null
        if (uri != null && qId != null) {
            runCatching {
                context.contentResolver.openInputStream(uri)?.use { stream ->
                    val bytes = stream.readBytes()
                    if (bytes.size <= 4 * 1024 * 1024) {
                        val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
                        val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                        draftImages[qId] = "data:$mime;base64,$b64"
                    }
                }
            }
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            LiquidGlassCard(raised = true) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        GlassPillBadge(
                            text = if (metrics?.isMathsOnly == true) "MATHS TRACK · 48H TASKS" else "DAILY HOMEWORK & 48H TASKS",
                            fg = p.warningFg,
                            bg = p.warningBg,
                            border = p.warningBorder
                        )
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = "Homework Portal",
                            color = p.inkPrimary,
                            fontSize = 20.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                    }
                    IconButton(onClick = onRefresh, enabled = !isBusy) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Refresh homework", tint = p.brandLight)
                    }
                }

                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatMetricTile(
                        label = "Completion",
                        value = "${(metrics?.completionRate ?: 0.0).toInt()}%",
                        accent = p.brandLight,
                        modifier = Modifier.weight(1f)
                    )
                    StatMetricTile(
                        label = "Pending",
                        value = "${metrics?.pendingCount ?: 0}",
                        accent = if ((metrics?.pendingCount ?: 0) > 0) p.warningFg else p.successFg,
                        modifier = Modifier.weight(1f)
                    )
                    StatMetricTile(
                        label = "Avg Score",
                        value = "${(metrics?.averageScorePercentage ?: 0.0).toInt()}%",
                        accent = p.successFg,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }

        // Filter row
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                listOf(
                    "ALL" to "All (${assignments.size})",
                    "PENDING" to "Pending (${metrics?.pendingCount ?: 0})",
                    "COMPLETED" to "Done (${metrics?.completedCount ?: 0})",
                    "EXPIRED" to "Expired (${metrics?.expiredCount ?: 0})"
                ).forEach { (key, label) ->
                    val active = filterStatus == key
                    GlassPillBadge(
                        text = label,
                        fg = if (active) p.onBrand else p.inkSecondary,
                        bg = if (active) p.brand else p.cardSurface,
                        border = if (active) p.brand else p.cardBorder,
                        modifier = Modifier.clickable { filterStatus = key }
                    )
                }
            }
        }

        if (!errorMessage.isNullOrBlank()) {
            item {
                LiquidGlassCard(tintBg = p.dangerBg, tintBorder = p.dangerBorder) {
                    Text(errorMessage, color = p.dangerFg, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                    Spacer(Modifier.height(10.dp))
                    GlassSecondaryButton(text = "Retry Loading Homework", icon = Icons.Rounded.Refresh, onClick = onRefresh)
                }
            }
        }

        if (filtered.isEmpty()) {
            item {
                LiquidGlassCard {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(Icons.Rounded.AssignmentTurnedIn, contentDescription = null, tint = p.inkMuted, modifier = Modifier.size(32.dp))
                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = if (overview == null) "Loading your daily homework…" else "No homework in this filter.",
                            color = p.inkPrimary,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 14.sp
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "Daily Maths MCQs and syllabus mastery tasks auto-assign every day with a 48h window.",
                            color = p.inkMuted,
                            fontSize = 12.sp
                        )
                    }
                }
            }
        } else {
            itemsIndexed(filtered, key = { idx, item -> "hw_${idx}_${item.id}" }) { _, hw ->
                val isSelected = selectedAssignment?.id == hw.id
                HomeworkListRowCard(
                    hw = hw,
                    isSelected = isSelected,
                    onClick = { selectedHomeworkId = hw.id }
                )
            }
        }

        if (selectedAssignment != null) {
            item {
                val hw = selectedAssignment
                val isPending = hw.status == "PENDING"
                val isCompleted = hw.status == "COMPLETED"
                val totalQ = hw.questions.size
                val answeredCount = hw.questions.count {
                    !draftAnswers[it.id].isNullOrBlank() || !draftImages[it.id].isNullOrBlank()
                }

                LiquidGlassCard(raised = true) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        GlassPillBadge(
                            text = hw.subjectName.uppercase(),
                            fg = p.warningFg,
                            bg = p.warningBg,
                            border = p.warningBorder
                        )
                        GlassPillBadge(
                            text = formatDueCountdown(hw.dueAt, hw.status),
                            fg = when (hw.status) {
                                "COMPLETED" -> p.successFg
                                "EXPIRED" -> p.dangerFg
                                else -> p.warningFg
                            },
                            bg = when (hw.status) {
                                "COMPLETED" -> p.successBg
                                "EXPIRED" -> p.dangerBg
                                else -> p.warningBg
                            },
                            border = when (hw.status) {
                                "COMPLETED" -> p.successBorder
                                "EXPIRED" -> p.dangerBorder
                                else -> p.warningBorder
                            }
                        )
                    }

                    Spacer(Modifier.height(10.dp))
                    Text(hw.title, color = p.inkPrimary, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    Text("${hw.topicTitle ?: "Syllabus Check"} · ${hw.totalQuestions} Questions · ${hw.maxMarks} marks", color = p.inkSecondary, fontSize = 12.sp)

                    if (isPending && hw.aiTutorRecommended) {
                        Spacer(Modifier.height(10.dp))
                        LiquidGlassCard(
                            tintBg = p.cardSurface,
                            tintBorder = p.cardBorder,
                            contentPadding = PaddingValues(10.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = "Unsure how to solve? Learn with AI Tutor first.",
                                    color = p.inkSecondary,
                                    fontSize = 12.sp,
                                    modifier = Modifier.weight(1f)
                                )
                                TextButton(onClick = onOpenTutor) {
                                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Ask AI", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }

                    if (isCompleted && hw.score != null) {
                        val scoreLabel = if (hw.score % 1.0 == 0.0) "${hw.score.toInt()}" else "${hw.score}"
                        Spacer(Modifier.height(10.dp))
                        GlassPillBadge(
                            text = "Scored $scoreLabel/${hw.maxMarks} (${(hw.percentage ?: 0.0).toInt()}%)",
                            fg = p.successFg,
                            bg = p.successBg,
                            border = p.successBorder,
                            icon = Icons.Rounded.CheckCircle
                        )
                    }

                    val overallAiNote = hw.aiFeedback?.overallFeedback
                    if (isCompleted && !overallAiNote.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        LiquidGlassCard(tintBg = p.successBg, tintBorder = p.successBorder, contentPadding = PaddingValues(10.dp)) {
                            Text("AI Feedback: $overallAiNote", color = p.successFg, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }

                    Spacer(Modifier.height(14.dp))

                    hw.questions.forEachIndexed { idx, q ->
                        val chosenId = if (isPending) (draftAnswers[q.id] ?: "") else (hw.answers?.get(q.id) ?: "")
                        val hasImg = !draftImages[q.id].isNullOrBlank()
                        val isSubjective = q.type == "SUBJECTIVE" || q.options.isEmpty()
                        val perQEval = hw.aiFeedback?.perQuestion?.get(q.id)

                        LiquidGlassCard(
                            modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp),
                            cornerRadius = 16.dp,
                            contentPadding = PaddingValues(12.dp)
                        ) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(
                                    text = "Q${idx + 1}. ${q.text}",
                                    color = p.inkPrimary,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    lineHeight = 20.sp,
                                    modifier = Modifier.weight(1f)
                                )
                                Text(
                                    text = if (isSubjective) "Sub·${q.marks}m" else "${q.marks}m",
                                    color = p.inkMuted,
                                    fontSize = 11.sp
                                )
                            }
                            Spacer(Modifier.height(10.dp))

                            if (isSubjective) {
                                OutlinedTextField(
                                    value = chosenId,
                                    onValueChange = { if (isPending && !isBusy) draftAnswers[q.id] = it },
                                    enabled = isPending && !isBusy,
                                    label = { Text("Typed Solution or Notes") },
                                    minLines = 3,
                                    colors = glassOutlinedTextFieldColors(),
                                    modifier = Modifier.fillMaxWidth()
                                )
                                if (isPending) {
                                    Spacer(Modifier.height(8.dp))
                                    GlassSecondaryButton(
                                        text = if (hasImg) "✓ Notebook Photo Attached (Tap to Replace)" else "Attach Notebook Photo",
                                        icon = Icons.Rounded.AddAPhoto,
                                        enabled = !isBusy,
                                        onClick = {
                                            pendingImageQuestionId = q.id
                                            imagePicker.launch("image/*")
                                        },
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                }
                            } else {
                                q.options.forEach { opt ->
                                    val isChosen = chosenId == opt.id
                                    val showCorrect = !isPending && opt.correct == true
                                    val showWrong = !isPending && isChosen && opt.correct == false

                                    val bg = when {
                                        showCorrect -> p.successBg
                                        showWrong -> p.dangerBg
                                        isChosen -> p.brandBg
                                        else -> p.inputBg
                                    }
                                    val borderColor = when {
                                        showCorrect -> p.successBorder
                                        showWrong -> p.dangerBorder
                                        isChosen -> p.brand
                                        else -> p.cardBorder
                                    }
                                    val textColor = when {
                                        showCorrect -> p.successFg
                                        showWrong -> p.dangerFg
                                        isChosen -> p.inkPrimary
                                        else -> p.inkSecondary
                                    }

                                    Surface(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(vertical = 3.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .clickable(enabled = isPending && !isBusy) {
                                                draftAnswers[q.id] = opt.id
                                            },
                                        color = bg,
                                        shape = RoundedCornerShape(12.dp),
                                        border = BorderStroke(if (isChosen || showCorrect || showWrong) 1.5.dp else 1.dp, borderColor)
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Text(
                                                text = "${opt.id}.",
                                                color = if (isChosen) p.brandLight else p.inkMuted,
                                                fontWeight = FontWeight.Bold,
                                                fontSize = 13.sp
                                            )
                                            Spacer(Modifier.width(8.dp))
                                            Text(
                                                text = opt.text,
                                                color = textColor,
                                                fontSize = 13.sp,
                                                fontWeight = if (isChosen || showCorrect) FontWeight.SemiBold else FontWeight.Normal,
                                                modifier = Modifier.weight(1f)
                                            )
                                            if (showCorrect) {
                                                Icon(Icons.Rounded.CheckCircle, contentDescription = "Correct", tint = p.successFg, modifier = Modifier.size(16.dp))
                                            } else if (showWrong) {
                                                Icon(Icons.Rounded.Cancel, contentDescription = "Incorrect", tint = p.dangerFg, modifier = Modifier.size(16.dp))
                                            }
                                        }
                                    }
                                }
                            }

                            if (!isPending && perQEval != null) {
                                val ps = if (perQEval.score % 1.0 == 0.0) "${perQEval.score.toInt()}" else "${perQEval.score}"
                                Spacer(Modifier.height(6.dp))
                                Text(
                                    text = "AI Score ($ps/${perQEval.maxMarks}): ${perQEval.feedback}",
                                    color = p.successFg,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }

                            if (!isPending && !q.explanation.isNullOrBlank()) {
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = "Explanation: ${q.explanation}",
                                    color = p.inkMuted,
                                    fontSize = 12.sp,
                                    lineHeight = 17.sp
                                )
                            }
                        }
                    }

                    if (isPending && totalQ > 0) {
                        Spacer(Modifier.height(6.dp))
                        GlassPrimaryButton(
                            text = if (answeredCount < totalQ) {
                                "Complete $answeredCount / $totalQ to Submit"
                            } else {
                                "Submit & AI Evaluate ($totalQ/$totalQ)"
                            },
                            icon = Icons.Rounded.Check,
                            enabled = answeredCount == totalQ && !isBusy,
                            loading = isBusy,
                            onClick = { onSubmitHomework(hw.id, draftAnswers.toMap(), draftImages.toMap()) },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeworkListRowCard(
    hw: HomeworkAssignmentItem,
    isSelected: Boolean,
    onClick: () -> Unit
) {
    val p = LocalGlassPalette.current
    val statusFg = when (hw.status) {
        "COMPLETED" -> p.successFg
        "EXPIRED" -> p.dangerFg
        else -> p.warningFg
    }
    val statusBg = when (hw.status) {
        "COMPLETED" -> p.successBg
        "EXPIRED" -> p.dangerBg
        else -> p.warningBg
    }
    val statusBorder = when (hw.status) {
        "COMPLETED" -> p.successBorder
        "EXPIRED" -> p.dangerBorder
        else -> p.warningBorder
    }

    LiquidGlassCard(
        raised = isSelected,
        tintBg = if (isSelected) p.cardRaised else p.cardSurface,
        tintBorder = if (isSelected) p.brand else p.cardBorder,
        onClick = onClick
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = hw.subjectName,
                color = p.brandLight,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
            GlassPillBadge(text = hw.status, fg = statusFg, bg = statusBg, border = statusBorder)
        }
        Spacer(Modifier.height(4.dp))
        Text(
            text = hw.title,
            color = p.inkPrimary,
            fontSize = 15.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis
        )
        Spacer(Modifier.height(4.dp))
        val footer = if (hw.status == "COMPLETED" && hw.score != null) {
            val scoreLabel = if (hw.score % 1.0 == 0.0) "${hw.score.toInt()}" else "${hw.score}"
            "Score $scoreLabel/${hw.maxMarks} (${(hw.percentage ?: 0.0).toInt()}%)"
        } else {
            "${hw.totalQuestions} MCQs · ${formatDueCountdown(hw.dueAt, hw.status)}"
        }
        Text(text = footer, color = p.inkMuted, fontSize = 12.sp)
    }
}

private fun formatDueCountdown(dueIso: String, status: String): String {
    if (status == "COMPLETED") return "Completed"
    if (status == "EXPIRED") return "Expired (48h)"
    return runCatching {
        val due = Instant.parse(dueIso)
        val mins = Duration.between(Instant.now(), due).toMinutes()
        if (mins <= 0) "Due now"
        else "${mins / 60}h ${mins % 60}m left"
    }.getOrDefault("48h window")
}
