package com.modernlearners.student.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.data.model.CompletedSyllabusTopicItem
import com.modernlearners.student.data.model.PracticePaperSummary
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette

@Composable
fun PracticeScreen(
    completedTopics: List<CompletedSyllabusTopicItem>,
    myPapers: List<PracticePaperSummary>,
    classSharedPapers: List<PracticePaperSummary>,
    isGenerating: Boolean,
    onGeneratePaper: (
        chapterTitle: String,
        subjectName: String?,
        topicId: String?,
        questionCount: Int,
        durationMinutes: Int,
        studentPrompt: String?,
        shareWithClass: Boolean,
        refName: String?,
        refMime: String?,
        refBytes: ByteArray?
    ) -> Unit,
    onImportHtml: (String) -> Unit,
    onToggleVisibility: (paperId: String, nextVisibility: String) -> Unit,
    onStartPracticePaper: (PracticePaperSummary) -> Unit,
    onOpenPracticeResult: (String) -> Unit
) {
    val p = LocalGlassPalette.current
    val ctx = LocalContext.current

    var chapterTitle by remember { mutableStateOf("") }
    var subjectName by remember { mutableStateOf("") }
    var selectedTopicId by remember { mutableStateOf<String?>(null) }
    var questionCount by remember { mutableIntStateOf(8) }
    var durationMinutes by remember { mutableIntStateOf(25) }
    var studentPrompt by remember { mutableStateOf("") }
    var shareWithClass by remember { mutableStateOf(false) }

    var refName by remember { mutableStateOf<String?>(null) }
    var refMime by remember { mutableStateOf<String?>(null) }
    var refBytes by remember { mutableStateOf<ByteArray?>(null) }

    var briefingPaper by remember { mutableStateOf<PracticePaperSummary?>(null) }
    var showPasteHtmlModal by remember { mutableStateOf(false) }
    var pasteHtmlText by remember { mutableStateOf("") }

    val refPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            refMime = ctx.contentResolver.getType(uri) ?: "image/jpeg"
            refName = uri.lastPathSegment?.substringAfterLast('/') ?: "reference.jpg"
            refBytes = ctx.contentResolver.openInputStream(uri)?.use { it.readBytes() }
        }
    }

    val htmlFilePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            val content = ctx.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
            if (!content.isNullOrBlank()) onImportHtml(content)
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Completed Topics Auto-Populated from Syllabus
        item {
            LiquidGlassCard(raised = true) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "ICSE Practice Paper Generator",
                        color = p.inkPrimary,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold
                    )
                    GlassPillBadge(
                        text = "AI + Past Trends",
                        fg = p.brandLight,
                        bg = p.brandBg,
                        border = p.brandBorder
                    )
                }

                if (completedTopics.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Text(
                        text = "Completed Syllabus Topics (tap to auto-fill):",
                        color = p.inkSecondary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    completedTopics.take(6).forEach { topic ->
                        val isJustNow = topic.completionRecency == "COMPLETED_JUST_NOW"
                        LiquidGlassCard(
                            cornerRadius = 12.dp,
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                            onClick = {
                                chapterTitle = topic.title
                                subjectName = topic.subjectName
                                selectedTopicId = topic.id
                            },
                            modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(topic.title, color = p.inkPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                    Text(topic.subjectName, color = p.inkMuted, fontSize = 11.sp)
                                }
                                GlassPillBadge(
                                    text = topic.completedLabel,
                                    fg = if (isJustNow) p.successFg else p.brandLight,
                                    bg = if (isJustNow) p.successBg else p.brandBg,
                                    border = if (isJustNow) p.successBorder else p.brandBorder
                                )
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))
                OutlinedTextField(
                    value = chapterTitle,
                    onValueChange = { chapterTitle = it },
                    label = { Text("Chapter Name (e.g. Atomic Structure)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp)
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = subjectName,
                    onValueChange = { subjectName = it },
                    label = { Text("Subject (Optional, e.g. Chemistry)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp)
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = studentPrompt,
                    onValueChange = { studentPrompt = it },
                    label = { Text("Custom Instructions") },
                    placeholder = {
                        Text("Tip: Attach a previous question paper photo below for exact pattern clarity, or request ICSE Board 2-mark/5-mark focus.")
                    },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp)
                )

                Spacer(modifier = Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    FilterChip(
                        selected = questionCount == 6,
                        onClick = { questionCount = 6; durationMinutes = 15 },
                        label = { Text("6 Q • 15m") }
                    )
                    FilterChip(
                        selected = questionCount == 8,
                        onClick = { questionCount = 8; durationMinutes = 25 },
                        label = { Text("8 Q • 25m") }
                    )
                    FilterChip(
                        selected = questionCount == 12,
                        onClick = { questionCount = 12; durationMinutes = 40 },
                        label = { Text("12 Q • 40m") }
                    )
                }

                Spacer(modifier = Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    TextButton(onClick = { refPicker.launch("*/*") }) {
                        Icon(Icons.Rounded.AttachFile, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(refName ?: "Attach Past Paper (Optional)")
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Share", color = p.inkMuted, fontSize = 12.sp)
                        Switch(checked = shareWithClass, onCheckedChange = { shareWithClass = it })
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))
                GlassPrimaryButton(
                    text = if (isGenerating) "Generating ICSE Paper..." else "Generate Practice Paper",
                    icon = Icons.Rounded.AutoAwesome,
                    loading = isGenerating,
                    enabled = chapterTitle.trim().isNotEmpty(),
                    onClick = {
                        onGeneratePaper(
                            chapterTitle,
                            subjectName.ifBlank { null },
                            selectedTopicId,
                            questionCount,
                            durationMinutes,
                            studentPrompt.ifBlank { null },
                            shareWithClass,
                            refName,
                            refMime,
                            refBytes
                        )
                    },
                    modifier = Modifier.fillMaxWidth()
                )

                // Compact subtle Import / Paste HTML utility buttons matching prompt #7
                Spacer(modifier = Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    TextButton(onClick = { htmlFilePicker.launch("text/html") }) {
                        Text("Import HTML", fontSize = 11.sp, color = p.inkMuted)
                    }
                    TextButton(onClick = { showPasteHtmlModal = true }) {
                        Text("Paste HTML", fontSize = 11.sp, color = p.inkMuted)
                    }
                }
            }
        }

        // My Practice Papers
        item {
            Text(
                text = "Your Practice Papers (${myPapers.size})",
                color = p.inkPrimary,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold
            )
        }

        if (myPapers.isEmpty()) {
            item {
                LiquidGlassCard {
                    Text(
                        text = "No practice papers yet. Generate one above from any completed chapter.",
                        color = p.inkMuted,
                        fontSize = 13.sp
                    )
                }
            }
        } else {
            itemsIndexed(myPapers, key = { idx, paper -> "my_${idx}_${paper.id}" }) { _, paper ->
                PracticePaperCard(
                    paper = paper,
                    isOwned = true,
                    onStartClick = { briefingPaper = paper },
                    onToggleShare = {
                        val nextVis = if (paper.visibility == "SHARED_CLASS") "PRIVATE" else "SHARED_CLASS"
                        onToggleVisibility(paper.id, nextVis)
                    },
                    onViewResult = {
                        paper.lastResultId?.let(onOpenPracticeResult)
                    }
                )
            }
        }

        if (classSharedPapers.isNotEmpty()) {
            item {
                Text(
                    text = "Shared by Classmates (${classSharedPapers.size})",
                    color = p.inkPrimary,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold
                )
            }
            itemsIndexed(classSharedPapers, key = { idx, paper -> "sh_${idx}_${paper.id}" }) { _, paper ->
                PracticePaperCard(
                    paper = paper,
                    isOwned = false,
                    onStartClick = { briefingPaper = paper },
                    onToggleShare = {},
                    onViewResult = {}
                )
            }
        }
    }

    // Animated Mission Briefing before entering locked practice mode
    briefingPaper?.let { paper ->
        AlertDialog(
            onDismissRequest = { briefingPaper = null },
            title = { Text(paper.title, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Pre-Practice Briefing",
                        color = p.brandLight,
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp
                    )
                    Text("• Questions: ${paper.totalQuestions} (${paper.totalMarks.toInt()} total marks)")
                    Text("• Scheduled Timer: ${paper.durationMinutes} minutes")
                    if (!paper.chapter.isNullOrBlank()) {
                        Text("• Focus Chapter: ${paper.chapter}")
                    }
                    LiquidGlassCard(
                        cornerRadius = 12.dp,
                        tintBg = p.warningBg,
                        tintBorder = p.warningBorder,
                        contentPadding = PaddingValues(10.dp)
                    ) {
                        Text(
                            text = "Exam Focus Lock: Back navigation stays locked while the timer runs until you complete and submit your practice paper.",
                            color = p.warningFg,
                            fontSize = 12.sp
                        )
                    }
                }
            },
            confirmButton = {
                Button(onClick = {
                    val chosen = paper
                    briefingPaper = null
                    onStartPracticePaper(chosen)
                }) {
                    Text("Start Timed Practice")
                }
            },
            dismissButton = {
                TextButton(onClick = { briefingPaper = null }) { Text("Cancel") }
            }
        )
    }

    if (showPasteHtmlModal) {
        AlertDialog(
            onDismissRequest = { showPasteHtmlModal = false },
            title = { Text("Paste Practice Paper HTML") },
            text = {
                OutlinedTextField(
                    value = pasteHtmlText,
                    onValueChange = { pasteHtmlText = it },
                    label = { Text("HTML Document") },
                    minLines = 5,
                    modifier = Modifier.fillMaxWidth()
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (pasteHtmlText.isNotBlank()) {
                            onImportHtml(pasteHtmlText)
                            pasteHtmlText = ""
                            showPasteHtmlModal = false
                        }
                    }
                ) { Text("Import") }
            },
            dismissButton = {
                TextButton(onClick = { showPasteHtmlModal = false }) { Text("Close") }
            }
        )
    }
}

@Composable
private fun PracticePaperCard(
    paper: PracticePaperSummary,
    isOwned: Boolean,
    onStartClick: () -> Unit,
    onToggleShare: () -> Unit,
    onViewResult: () -> Unit
) {
    val p = LocalGlassPalette.current
    LiquidGlassCard {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            GlassPillBadge(
                text = paper.chapter ?: paper.subjectName ?: "Practice",
                fg = p.brandLight,
                bg = p.brandBg,
                border = p.brandBorder
            )
            Text(
                text = "${paper.totalQuestions} Q • ${paper.durationMinutes}m • ${paper.totalMarks.toInt()}M",
                color = p.inkMuted,
                fontSize = 11.sp
            )
        }
        Spacer(modifier = Modifier.height(8.dp))
        Text(paper.title, color = p.inkPrimary, fontSize = 15.sp, fontWeight = FontWeight.Bold)
        Spacer(modifier = Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            GlassPrimaryButton(
                text = "Start Answer",
                icon = Icons.Rounded.PlayArrow,
                onClick = onStartClick,
                modifier = Modifier.weight(1f)
            )
            if (isOwned) {
                GlassSecondaryButton(
                    text = if (paper.visibility == "SHARED_CLASS") "Shared" else "Share",
                    icon = Icons.Rounded.Share,
                    onClick = onToggleShare
                )
            }
            if (!paper.lastResultId.isNullOrBlank()) {
                GlassSecondaryButton(
                    text = "Score",
                    onClick = onViewResult
                )
            }
        }
    }
}
