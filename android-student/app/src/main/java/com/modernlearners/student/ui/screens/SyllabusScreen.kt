package com.modernlearners.student.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.data.model.SyllabusOverviewResponse
import com.modernlearners.student.data.model.SyllabusTopicItem
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette

@Composable
fun SyllabusScreen(
    overview: SyllabusOverviewResponse?,
    isBusy: Boolean,
    onCreatePlan: (title: String, subject: String, rawText: String, dailyMins: Int) -> Unit,
    onUpdateTopic: (topicId: String, status: String?, stage: String?) -> Unit,
    onDeleteTopic: (topicId: String) -> Unit,
    onReplan: (planId: String) -> Unit
) {
    val p = LocalGlassPalette.current
    var showCreate by remember { mutableStateOf(false) }
    var planTitle by remember { mutableStateOf("") }
    var subjectName by remember { mutableStateOf("") }
    var topicsText by remember { mutableStateOf("") }
    var dailyMins by remember { mutableIntStateOf(60) }

    val stats = overview?.stats
    val plans = overview?.plans.orEmpty()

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
                    Column {
                        Text("Syllabus Study Planner", color = p.inkPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        Text(
                            "${stats?.completedCount ?: 0} completed • ${stats?.leftCount ?: 0} remaining (${stats?.completionRate ?: 0}%)",
                            color = p.inkMuted,
                            fontSize = 12.sp
                        )
                    }
                    GlassPrimaryButton(
                        text = "New Plan",
                        icon = Icons.Rounded.Add,
                        onClick = { showCreate = true }
                    )
                }

                Spacer(modifier = Modifier.height(10.dp))
                LinearProgressIndicator(
                    progress = { ((stats?.completionRate ?: 0.0) / 100.0).toFloat().coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth().height(8.dp),
                    color = p.brand,
                    trackColor = p.cardBorder
                )
            }
        }

        if (plans.isEmpty()) {
            item {
                LiquidGlassCard {
                    Text(
                        text = "Create your first syllabus plan! Completed topics appear automatically in Practice for instant ICSE paper generation.",
                        color = p.inkSecondary,
                        fontSize = 13.sp
                    )
                }
            }
        } else {
            plans.forEach { plan ->
                item(key = "hdr_${plan.id}") {
                    LiquidGlassCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                GlassPillBadge(
                                    text = plan.subjectName,
                                    fg = p.brandLight,
                                    bg = p.brandBg,
                                    border = p.brandBorder
                                )
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(plan.title, color = p.inkPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                Text("${plan.topics.size} topics • ${plan.dailyMinutes} min/day", color = p.inkMuted, fontSize = 11.sp)
                            }
                            GlassSecondaryButton(
                                text = "Replan",
                                icon = Icons.Rounded.AutoFixHigh,
                                enabled = !isBusy,
                                onClick = { onReplan(plan.id) }
                            )
                        }
                    }
                }

                itemsIndexed(plan.topics, key = { idx, topic -> "top_${plan.id}_${idx}_${topic.id}" }) { _, topic ->
                    TopicProgressRow(
                        topic = topic,
                        isBusy = isBusy,
                        onUpdateTopic = onUpdateTopic,
                        onDeleteTopic = onDeleteTopic
                    )
                }
            }
        }
    }

    if (showCreate) {
        AlertDialog(
            onDismissRequest = { showCreate = false },
            title = { Text("New Syllabus Plan") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = planTitle,
                        onValueChange = { planTitle = it },
                        label = { Text("Plan Title (e.g. ICSE Physics Term 2)") },
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = subjectName,
                        onValueChange = { subjectName = it },
                        label = { Text("Subject (e.g. Physics)") },
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = topicsText,
                        onValueChange = { topicsText = it },
                        label = { Text("Chapters / Topics (one per line)") },
                        minLines = 4
                    )
                }
            },
            confirmButton = {
                GlassPrimaryButton(
                    text = "Create Plan",
                    enabled = planTitle.isNotBlank() && subjectName.isNotBlank() && topicsText.isNotBlank(),
                    onClick = {
                        onCreatePlan(planTitle, subjectName, topicsText, dailyMins)
                        planTitle = ""
                        subjectName = ""
                        topicsText = ""
                        showCreate = false
                    }
                )
            },
            dismissButton = {
                TextButton(onClick = { showCreate = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun TopicProgressRow(
    topic: SyllabusTopicItem,
    isBusy: Boolean,
    onUpdateTopic: (topicId: String, status: String?, stage: String?) -> Unit,
    onDeleteTopic: (topicId: String) -> Unit
) {
    val p = LocalGlassPalette.current
    val isDone = topic.status == "COMPLETED"
    val stages = listOf("UNDERSTAND", "LEARN", "TEST", "REPEAT")

    LiquidGlassCard(cornerRadius = 16.dp) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(topic.title, color = p.inkPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                Text(
                    text = topic.assignedTimeSlot ?: "${topic.estimatedMinutes} min",
                    color = p.inkMuted,
                    fontSize = 11.sp
                )
            }
            if (isDone) {
                GlassPillBadge(
                    text = "Completed",
                    fg = p.successFg,
                    bg = p.successBg,
                    border = p.successBorder,
                    icon = Icons.Rounded.CheckCircle
                )
            }
        }
        Spacer(modifier = Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            stages.forEach { st ->
                val active = topic.currentStage == st
                FilterChip(
                    selected = active,
                    enabled = !isBusy,
                    onClick = { onUpdateTopic(topic.id, if (!isDone) st else null, st) },
                    label = { Text(st.lowercase().replaceFirstChar { it.uppercase() }, fontSize = 11.sp) }
                )
            }
        }
        Spacer(modifier = Modifier.height(4.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GlassSecondaryButton(
                text = if (isDone) "Reopen" else "Mark Completed",
                enabled = !isBusy,
                onClick = { onUpdateTopic(topic.id, if (isDone) "UNDERSTAND" else "COMPLETED", null) },
                modifier = Modifier.weight(1f)
            )
            GlassSecondaryButton(
                text = "Doubtful",
                enabled = !isBusy,
                onClick = { onUpdateTopic(topic.id, "HIGHLY_DOUBTFUL", null) }
            )
            IconButton(
                onClick = { onDeleteTopic(topic.id) },
                enabled = !isBusy
            ) {
                Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete topic", tint = p.dangerFg)
            }
        }
    }
}
