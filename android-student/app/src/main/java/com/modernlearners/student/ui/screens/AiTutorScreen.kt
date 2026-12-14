package com.modernlearners.student.ui.screens

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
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
import androidx.core.content.ContextCompat
import com.modernlearners.student.data.model.StudyVideoResource
import com.modernlearners.student.data.model.TutorHistoryResponse
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette

@Composable
fun AiTutorScreen(
    history: TutorHistoryResponse?,
    videos: List<StudyVideoResource>,
    isSending: Boolean,
    onAskTutor: (question: String, mode: String, topicId: String?, subjectHint: String?) -> Unit,
    onSearchVideos: (query: String, subject: String) -> Unit
) {
    val p = LocalGlassPalette.current
    val ctx = LocalContext.current

    var activeSubTab by remember { mutableIntStateOf(0) } // 0 = AI Mentor, 1 = Study Videos
    var mode by remember { mutableStateOf("SOCRATIC") }
    var selectedTopicId by remember { mutableStateOf<String?>(null) }
    var subjectHint by remember { mutableStateOf("") }
    var inputQuestion by remember { mutableStateOf("") }
    var voiceLang by remember { mutableStateOf("en-IN") }
    var isListening by remember { mutableStateOf(false) }

    var videoQuery by remember { mutableStateOf("ICSE Science physics light refraction") }

    val startVoiceCapture: () -> Unit = {
        if (SpeechRecognizer.isRecognitionAvailable(ctx)) {
            val sr = SpeechRecognizer.createSpeechRecognizer(ctx)
            sr.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) { isListening = true }
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() { isListening = false }
                override fun onError(error: Int) { isListening = false; sr.destroy() }
                override fun onResults(results: Bundle?) {
                    isListening = false
                    val spoken = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    if (!spoken.isNullOrBlank()) {
                        inputQuestion = if (inputQuestion.isBlank()) spoken else "$inputQuestion $spoken"
                    }
                    sr.destroy()
                }
                override fun onPartialResults(partialResults: Bundle?) {}
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, voiceLang)
            }
            sr.startListening(intent)
        }
    }

    val micPermLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) startVoiceCapture()
    }

    Column(modifier = Modifier.fillMaxSize()) {
        // Mode & Sub-tab Header
        LiquidGlassCard(
            cornerRadius = 0.dp,
            raised = true,
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = activeSubTab == 0,
                        onClick = { activeSubTab = 0 },
                        label = { Text("Ask AI Tutor") }
                    )
                    FilterChip(
                        selected = activeSubTab == 1,
                        onClick = { activeSubTab = 1 },
                        label = { Text("Study Videos") }
                    )
                }
                GlassPillBadge(
                    text = "${history?.quota?.remaining ?: 25}/${history?.quota?.limit ?: 25} left",
                    fg = p.brandLight,
                    bg = p.brandBg,
                    border = p.brandBorder
                )
            }

            if (activeSubTab == 0) {
                Spacer(modifier = Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = if (mode == "SOCRATIC") "Socratic Mode (Guided Why?)" else "Direct Answer Mode",
                        color = p.inkSecondary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium
                    )
                    Switch(
                        checked = mode == "SOCRATIC",
                        onCheckedChange = { mode = if (it) "SOCRATIC" else "DIRECT" }
                    )
                }
            }
        }

        if (activeSubTab == 0) {
            LazyColumn(
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                val messages = history?.messages.orEmpty()
                if (messages.isEmpty()) {
                    item {
                        LiquidGlassCard {
                            Text(
                                text = "Ask any ICSE/CBSE concept doubt in English or Hindi. Tap the mic to dictate by voice!",
                                color = p.inkSecondary,
                                fontSize = 13.sp
                            )
                        }
                    }
                } else {
                    itemsIndexed(messages, key = { idx, msg -> "msg_${idx}_${msg.id}" }) { _, msg ->
                        val isUser = msg.role == "user"
                        LiquidGlassCard(
                            cornerRadius = 18.dp,
                            tintBg = if (isUser) p.brandBg else p.cardSurface,
                            tintBorder = if (isUser) p.brandBorder else p.cardBorder
                        ) {
                            Text(
                                text = if (isUser) "YOU" else "AI MENTOR • ${msg.mode}",
                                color = if (isUser) p.brandLight else p.successFg,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(msg.content, color = p.inkPrimary, fontSize = 14.sp, lineHeight = 20.sp)

                            val vids = msg.youtubeQueries.orEmpty()
                            if (vids.isNotEmpty()) {
                                Spacer(modifier = Modifier.height(8.dp))
                                vids.take(3).forEach { v ->
                                    TextButton(onClick = {
                                        ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(v.url)))
                                    }) {
                                        Icon(Icons.Rounded.PlayCircle, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(v.title, maxLines = 1)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Native Composer Bar with English / Hindi Voice Recognition
            LiquidGlassCard(
                cornerRadius = 0.dp,
                raised = true,
                contentPadding = PaddingValues(12.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    TextButton(
                        onClick = { voiceLang = if (voiceLang == "en-IN") "hi-IN" else "en-IN" },
                        contentPadding = PaddingValues(horizontal = 6.dp)
                    ) {
                        Text(if (voiceLang == "en-IN") "EN" else "HI", fontWeight = FontWeight.Bold)
                    }
                    IconButton(onClick = {
                        val granted = ContextCompat.checkSelfPermission(
                            ctx, Manifest.permission.RECORD_AUDIO
                        ) == PackageManager.PERMISSION_GRANTED
                        if (granted) startVoiceCapture()
                        else micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                    }) {
                        Icon(
                            imageVector = if (isListening) Icons.Rounded.GraphicEq else Icons.Rounded.Mic,
                            contentDescription = "Voice Dictate",
                            tint = if (isListening) p.dangerFg else p.brandLight
                        )
                    }
                    OutlinedTextField(
                        value = inputQuestion,
                        onValueChange = { inputQuestion = it },
                        placeholder = { Text("Ask AI Mentor...") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp)
                    )
                    GlassPrimaryButton(
                        text = "Ask",
                        loading = isSending,
                        enabled = inputQuestion.trim().isNotEmpty(),
                        onClick = {
                            val q = inputQuestion
                            inputQuestion = ""
                            onAskTutor(q, mode, selectedTopicId, subjectHint.ifBlank { null })
                        }
                    )
                }
            }
        } else {
            Column(modifier = Modifier.weight(1f).padding(16.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = videoQuery,
                        onValueChange = { videoQuery = it },
                        label = { Text("Search topic") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp)
                    )
                    GlassPrimaryButton(
                        text = "Find",
                        onClick = { onSearchVideos(videoQuery, subjectHint) }
                    )
                }
                Spacer(modifier = Modifier.height(12.dp))
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    itemsIndexed(videos, key = { idx, v -> "vid_${idx}_${v.url}" }) { _, v ->
                        LiquidGlassCard(onClick = {
                            ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(v.url)))
                        }) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.PlayCircle, contentDescription = null, tint = p.dangerFg, modifier = Modifier.size(30.dp))
                                Spacer(modifier = Modifier.width(10.dp))
                                Column {
                                    Text(v.title, color = p.inkPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                    Text(v.resolvedChannel, color = p.inkMuted, fontSize = 11.sp)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
