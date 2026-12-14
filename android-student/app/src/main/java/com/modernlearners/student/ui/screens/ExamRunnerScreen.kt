package com.modernlearners.student.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.File
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.data.model.AttemptDeliveryData
import com.modernlearners.student.data.model.AttemptQuestionItem
import com.modernlearners.student.data.model.SavedAttemptAnswer
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette
import kotlinx.coroutines.delay

@Composable
fun ExamRunnerScreen(
    delivery: AttemptDeliveryData,
    isSubmitting: Boolean,
    isUploading: Boolean,
    statusBanner: String?,
    onSaveAnswer: (questionKey: String, selected: List<String>?, text: String?, numeric: Double?) -> Unit,
    onUploadHandwritten: (examQuestionId: String, fileName: String, mimeType: String, bytes: ByteArray) -> Unit,
    onSubmitExam: () -> Unit,
    onExitWarningDismiss: () -> Unit
) {
    val p = LocalGlassPalette.current
    val ctx = LocalContext.current
    var currentIndex by remember { mutableIntStateOf(0) }
    var remainingSec by remember(delivery.attemptId) { mutableLongStateOf(delivery.remainingSeconds) }
    var showSubmitConfirm by remember { mutableStateOf(false) }

    // Local draft state keyed by questionKey
    val answers = remember(delivery.attemptId) {
        mutableStateMapOf<String, SavedAttemptAnswer>().apply {
            delivery.questions.forEach { q ->
                q.currentAnswer?.let { put(q.questionKey, it) }
            }
        }
    }

    // Countdown timer
    LaunchedEffect(delivery.attemptId) {
        while (remainingSec > 0) {
            delay(1000L)
            remainingSec -= 1L
        }
        if (remainingSec <= 0 && !isSubmitting) {
            onSubmitExam()
        }
    }

    BackHandler(enabled = true) {
        showSubmitConfirm = true
    }

    val questions = delivery.questions
    val q: AttemptQuestionItem? = questions.getOrNull(currentIndex)
    val qKey = q?.questionKey ?: ""
    val currentSaved = answers[qKey]

    var cropBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var pendingCameraUri by remember { mutableStateOf<Uri?>(null) }

    val takePictureLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicture()
    ) { success ->
        val uri = pendingCameraUri
        if (success && uri != null) {
            ctx.contentResolver.openInputStream(uri)?.use { stream ->
                cropBitmap = BitmapFactory.decodeStream(stream)
            }
        }
    }

    val launchCamera: () -> Unit = {
        val dir = File(ctx.cacheDir, "camera").apply { mkdirs() }
        val file = File(dir, "capture_${System.currentTimeMillis()}.jpg")
        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
        pendingCameraUri = uri
        takePictureLauncher.launch(uri)
    }

    val cameraPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) launchCamera()
    }

    val pickImageLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            ctx.contentResolver.openInputStream(uri)?.use { stream ->
                cropBitmap = BitmapFactory.decodeStream(stream)
            }
        }
    }

    CosmicBackground {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
        ) {
            // Top Bar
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
                            text = delivery.examTitle,
                            color = p.inkPrimary,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                            maxLines = 1
                        )
                        Text(
                            text = "${delivery.subjectName} • Q ${currentIndex + 1}/${questions.size}",
                            color = p.inkMuted,
                            fontSize = 11.sp
                        )
                    }
                    GlassPillBadge(
                        text = formatCountdown(remainingSec),
                        fg = if (remainingSec < 120) p.dangerFg else p.brandLight,
                        bg = if (remainingSec < 120) p.dangerBg else p.brandBg,
                        border = if (remainingSec < 120) p.dangerBorder else p.brandBorder,
                        icon = Icons.Rounded.Timer
                    )
                }

                Spacer(modifier = Modifier.height(10.dp))

                // Question Palette
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    questions.forEachIndexed { idx, item ->
                        val ans = answers[item.questionKey]
                        val answered = !ans?.selectedOptions.isNullOrEmpty() ||
                            !ans?.answerText.isNullOrBlank() ||
                            ans?.numericAnswer != null ||
                            item.uploadedDocumentCount > 0
                        val isCurrent = idx == currentIndex
                        Box(
                            modifier = Modifier
                                .size(36.dp)
                                .clip(CircleShape)
                                .background(
                                    when {
                                        isCurrent -> p.brand
                                        answered -> p.successBg
                                        else -> p.cardSurface
                                    }
                                )
                                .border(
                                    width = 1.dp,
                                    color = when {
                                        isCurrent -> Color.White.copy(alpha = 0.4f)
                                        answered -> p.successBorder
                                        else -> p.cardBorder
                                    },
                                    shape = CircleShape
                                )
                                .clickable { currentIndex = idx },
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = "${idx + 1}",
                                color = if (isCurrent) p.onBrand else if (answered) p.successFg else p.inkSecondary,
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp
                            )
                        }
                    }
                }
            }

            if (!statusBanner.isNullOrBlank()) {
                Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
                    GlassPillBadge(
                        text = statusBanner,
                        fg = p.infoFg,
                        bg = p.infoBg,
                        border = p.infoBorder
                    )
                }
            }

            // Question Area
            if (q != null) {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .verticalScroll(rememberScrollState())
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    LiquidGlassCard(raised = true) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            GlassPillBadge(
                                text = q.type.replace("_", " ").uppercase(),
                                fg = p.brandLight,
                                bg = p.brandBg,
                                border = p.brandBorder
                            )
                            Text(
                                text = "${q.marks} Mark${if (q.marks == 1.0) "" else "s"}",
                                color = p.inkMuted,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 12.sp
                            )
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(
                            text = q.question.text,
                            color = p.inkPrimary,
                            fontSize = 16.sp,
                            lineHeight = 23.sp,
                            fontWeight = FontWeight.Medium
                        )
                    }

                    val qType = q.type.lowercase()
                    when {
                        qType == "mcq" || qType == "single_choice" || qType == "true_false" -> {
                            val options = if (qType == "true_false" && q.options.isEmpty()) {
                                listOf(
                                    com.modernlearners.student.data.model.AttemptOption("true", "True"),
                                    com.modernlearners.student.data.model.AttemptOption("false", "False")
                                )
                            } else q.options

                            val selected = currentSaved?.selectedOptions?.firstOrNull()
                            options.forEach { opt ->
                                val isSel = selected == opt.id
                                LiquidGlassCard(
                                    cornerRadius = 16.dp,
                                    tintBg = if (isSel) p.brandBg else p.cardSurface,
                                    tintBorder = if (isSel) p.brandBorder else p.cardBorder,
                                    onClick = {
                                        val next = SavedAttemptAnswer(selectedOptions = listOf(opt.id))
                                        answers[qKey] = next
                                        onSaveAnswer(qKey, listOf(opt.id), null, null)
                                    }
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        RadioButton(selected = isSel, onClick = null)
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text(opt.text, color = p.inkPrimary, fontSize = 15.sp)
                                    }
                                }
                            }
                        }

                        qType == "msq" || qType == "multiple_select" -> {
                            val selectedSet = currentSaved?.selectedOptions.orEmpty().toSet()
                            q.options.forEach { opt ->
                                val isSel = opt.id in selectedSet
                                LiquidGlassCard(
                                    cornerRadius = 16.dp,
                                    tintBg = if (isSel) p.brandBg else p.cardSurface,
                                    tintBorder = if (isSel) p.brandBorder else p.cardBorder,
                                    onClick = {
                                        val nextList = (selectedSet.toMutableSet().apply {
                                            if (isSel) remove(opt.id) else add(opt.id)
                                        }).toList()
                                        answers[qKey] = SavedAttemptAnswer(selectedOptions = nextList)
                                        onSaveAnswer(qKey, nextList, null, null)
                                    }
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Checkbox(checked = isSel, onCheckedChange = null)
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text(opt.text, color = p.inkPrimary, fontSize = 15.sp)
                                    }
                                }
                            }
                        }

                        qType == "numeric" -> {
                            var numStr by remember(qKey) {
                                mutableStateOf(currentSaved?.numericAnswer?.toString() ?: "")
                            }
                            OutlinedTextField(
                                value = numStr,
                                onValueChange = { incoming ->
                                    numStr = incoming
                                    val parsed = incoming.toDoubleOrNull()
                                    answers[qKey] = SavedAttemptAnswer(numericAnswer = parsed)
                                    if (parsed != null) onSaveAnswer(qKey, null, null, parsed)
                                },
                                label = { Text("Enter Numeric Answer") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                        }

                        else -> {
                            // short_answer, long_answer, fill_in_blank
                            var textVal by remember(qKey) { mutableStateOf(currentSaved?.answerText ?: "") }
                            LaunchedEffect(qKey, textVal) {
                                delay(750)
                                if (textVal.isNotEmpty() || currentSaved?.answerText != null) {
                                    onSaveAnswer(qKey, null, textVal, null)
                                }
                            }
                            OutlinedTextField(
                                value = textVal,
                                onValueChange = { incoming ->
                                    textVal = incoming
                                    answers[qKey] = SavedAttemptAnswer(answerText = incoming)
                                },
                                label = { Text(if (qType == "long_answer") "Write detailed answer" else "Write concise answer") },
                                minLines = if (qType == "long_answer") 6 else 3,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            if (qType == "short_answer" || qType == "long_answer") {
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    GlassSecondaryButton(
                                        text = if (isUploading) "Saving Draft..." else "Take Photo",
                                        icon = Icons.Rounded.CameraAlt,
                                        enabled = !isUploading,
                                        onClick = {
                                            val granted = ContextCompat.checkSelfPermission(
                                                ctx, Manifest.permission.CAMERA
                                            ) == PackageManager.PERMISSION_GRANTED
                                            if (granted) launchCamera()
                                            else cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                                        },
                                        modifier = Modifier.weight(1f)
                                    )
                                    GlassSecondaryButton(
                                        text = "Choose Image",
                                        icon = Icons.Rounded.Image,
                                        enabled = !isUploading,
                                        onClick = { pickImageLauncher.launch("image/*") },
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                                if (q.uploadedDocumentCount > 0) {
                                    Spacer(modifier = Modifier.height(4.dp))
                                    GlassPillBadge(
                                        text = "Draft photo saved (${q.uploadedDocumentCount}) • AI grades after submit",
                                        fg = p.successFg,
                                        bg = p.successBg,
                                        border = p.successBorder,
                                        icon = Icons.Rounded.CheckCircle
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Bottom Nav Controls
            LiquidGlassCard(
                cornerRadius = 0.dp,
                raised = true,
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    GlassSecondaryButton(
                        text = "Previous",
                        enabled = currentIndex > 0,
                        onClick = { if (currentIndex > 0) currentIndex -= 1 },
                        modifier = Modifier.weight(1f)
                    )
                    if (currentIndex < questions.lastIndex) {
                        GlassPrimaryButton(
                            text = "Next",
                            icon = Icons.Rounded.ArrowForward,
                            onClick = { currentIndex += 1 },
                            modifier = Modifier.weight(1f)
                        )
                    } else {
                        GlassPrimaryButton(
                            text = "Finish & Submit",
                            icon = Icons.Rounded.CheckCircle,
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
        val answeredCount = questions.count { item ->
            val ans = answers[item.questionKey]
            !ans?.selectedOptions.isNullOrEmpty() ||
                !ans?.answerText.isNullOrBlank() ||
                ans?.numericAnswer != null ||
                item.uploadedDocumentCount > 0
        }
        AlertDialog(
            onDismissRequest = {
                showSubmitConfirm = false
                onExitWarningDismiss()
            },
            title = { Text("Submit Examination?") },
            text = {
                Text("You have answered $answeredCount of ${questions.size} questions. Once submitted, objective answers are graded immediately and subjective answers go to OmniRoute AI check.")
            },
            confirmButton = {
                GlassPrimaryButton(
                    text = if (isSubmitting) "Submitting..." else "Submit Now",
                    onClick = {
                        showSubmitConfirm = false
                        onSubmitExam()
                    },
                    enabled = !isSubmitting
                )
            },
            dismissButton = {
                TextButton(onClick = { showSubmitConfirm = false }) { Text("Keep Working") }
            }
        )
    }

    cropBitmap?.let { bmp ->
        ImageCropperDialog(
            sourceBitmap = bmp,
            onDismiss = { cropBitmap = null },
            onCropped = { jpegBytes ->
                val targetQuestionId = q?.resolvedExamQuestionId ?: return@ImageCropperDialog
                cropBitmap = null
                onUploadHandwritten(targetQuestionId, "handwritten-answer.jpg", "image/jpeg", jpegBytes)
            }
        )
    }
}

fun formatCountdown(totalSeconds: Long): String {
    val s = totalSeconds.coerceAtLeast(0L)
    val mins = s / 60
    val secs = s % 60
    return "%02d:%02d".format(mins, secs)
}
