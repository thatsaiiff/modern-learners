package com.modernlearners.student.ui.components

import android.graphics.Bitmap
import android.graphics.Matrix
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Crop
import androidx.compose.material.icons.rounded.RotateRight
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.modernlearners.student.ui.theme.LocalGlassPalette
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min

/**
 * Interactive Liquid Glass Preview & Cropper for handwritten student answers.
 */
@Composable
fun ImageCropperDialog(
    sourceBitmap: Bitmap,
    onDismiss: () -> Unit,
    onCropped: (jpegBytes: ByteArray) -> Unit
) {
    val p = LocalGlassPalette.current
    var rotationDeg by remember { mutableIntStateOf(0) }
    val displayBitmap = remember(sourceBitmap, rotationDeg) {
        if (rotationDeg == 0) sourceBitmap
        else {
            val m = Matrix().apply { postRotate(rotationDeg.toFloat()) }
            Bitmap.createBitmap(sourceBitmap, 0, 0, sourceBitmap.width, sourceBitmap.height, m, true)
        }
    }

    var left by remember(rotationDeg) { mutableFloatStateOf(0.06f) }
    var top by remember(rotationDeg) { mutableFloatStateOf(0.08f) }
    var right by remember(rotationDeg) { mutableFloatStateOf(0.94f) }
    var bottom by remember(rotationDeg) { mutableFloatStateOf(0.92f) }
    var boxSize by remember { mutableStateOf(IntSize(1, 1)) }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        LiquidGlassCard(
            modifier = Modifier
                .fillMaxWidth(0.94f)
                .padding(vertical = 20.dp),
            cornerRadius = 22.dp,
            raised = true,
            tintBg = p.dialogBg
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    androidx.compose.material3.Icon(
                        Icons.Rounded.Crop,
                        contentDescription = null,
                        tint = p.brandLight,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "Preview & Crop Answer",
                        color = p.inkPrimary,
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp
                    )
                }
                GlassSecondaryButton(
                    text = "Rotate",
                    icon = Icons.Rounded.RotateRight,
                    onClick = { rotationDeg = (rotationDeg + 90) % 360 }
                )
            }

            Spacer(modifier = Modifier.height(10.dp))

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(340.dp)
                    .background(Color.Black, RoundedCornerShape(14.dp))
                    .onSizeChanged { boxSize = it }
                    .pointerInput(rotationDeg) {
                        var activeCorner = -1 // 0=TL,1=TR,2=BL,3=BR,4=MOVE
                        detectDragGestures(
                            onDragStart = { offset ->
                                val nx = offset.x / max(1, boxSize.width)
                                val ny = offset.y / max(1, boxSize.height)
                                val tol = 0.09f
                                activeCorner = when {
                                    kotlin.math.abs(nx - left) < tol && kotlin.math.abs(ny - top) < tol -> 0
                                    kotlin.math.abs(nx - right) < tol && kotlin.math.abs(ny - top) < tol -> 1
                                    kotlin.math.abs(nx - left) < tol && kotlin.math.abs(ny - bottom) < tol -> 2
                                    kotlin.math.abs(nx - right) < tol && kotlin.math.abs(ny - bottom) < tol -> 3
                                    nx in left..right && ny in top..bottom -> 4
                                    else -> -1
                                }
                            },
                            onDrag = { change, dragAmount ->
                                change.consume()
                                val dx = dragAmount.x / max(1, boxSize.width)
                                val dy = dragAmount.y / max(1, boxSize.height)
                                val minSpan = 0.14f
                                when (activeCorner) {
                                    0 -> {
                                        left = (left + dx).coerceIn(0f, right - minSpan)
                                        top = (top + dy).coerceIn(0f, bottom - minSpan)
                                    }
                                    1 -> {
                                        right = (right + dx).coerceIn(left + minSpan, 1f)
                                        top = (top + dy).coerceIn(0f, bottom - minSpan)
                                    }
                                    2 -> {
                                        left = (left + dx).coerceIn(0f, right - minSpan)
                                        bottom = (bottom + dy).coerceIn(top + minSpan, 1f)
                                    }
                                    3 -> {
                                        right = (right + dx).coerceIn(left + minSpan, 1f)
                                        bottom = (bottom + dy).coerceIn(top + minSpan, 1f)
                                    }
                                    4 -> {
                                        val w = right - left
                                        val h = bottom - top
                                        val nl = (left + dx).coerceIn(0f, 1f - w)
                                        val nt = (top + dy).coerceIn(0f, 1f - h)
                                        left = nl
                                        top = nt
                                        right = nl + w
                                        bottom = nt + h
                                    }
                                }
                            }
                        )
                    }
            ) {
                Image(
                    bitmap = displayBitmap.asImageBitmap(),
                    contentDescription = "Answer preview",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize()
                )
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val l = left * size.width
                    val t = top * size.height
                    val r = right * size.width
                    val b = bottom * size.height

                    // Dark scrim outside crop frame
                    val scrim = Color.Black.copy(alpha = 0.52f)
                    drawRect(scrim, topLeft = Offset.Zero, size = Size(size.width, t))
                    drawRect(scrim, topLeft = Offset(0f, b), size = Size(size.width, size.height - b))
                    drawRect(scrim, topLeft = Offset(0f, t), size = Size(l, b - t))
                    drawRect(scrim, topLeft = Offset(r, t), size = Size(size.width - r, b - t))

                    // Crop rectangle border + corner handles
                    drawRect(
                        color = Color(0xFFD9BC85),
                        topLeft = Offset(l, t),
                        size = Size(r - l, b - t),
                        style = Stroke(width = 2.5.dp.toPx())
                    )
                    val handleR = 7.dp.toPx()
                    listOf(Offset(l, t), Offset(r, t), Offset(l, b), Offset(r, b)).forEach { pt ->
                        drawCircle(Color(0xFF101114), radius = handleR, center = pt)
                        drawCircle(Color(0xFFD9BC85), radius = handleR * 0.65f, center = pt)
                    }
                }
            }

            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "Drag corners or box to frame your handwritten answer.",
                color = p.inkMuted,
                fontSize = 11.sp
            )
            Spacer(modifier = Modifier.height(12.dp))

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                GlassSecondaryButton(
                    text = "Cancel",
                    onClick = onDismiss,
                    modifier = Modifier.weight(1f)
                )
                GlassPrimaryButton(
                    text = "Crop & Send",
                    onClick = {
                        val sx = (left * displayBitmap.width).toInt().coerceIn(0, displayBitmap.width - 1)
                        val sy = (top * displayBitmap.height).toInt().coerceIn(0, displayBitmap.height - 1)
                        val sw = ((right - left) * displayBitmap.width).toInt().coerceIn(1, displayBitmap.width - sx)
                        val sh = ((bottom - top) * displayBitmap.height).toInt().coerceIn(1, displayBitmap.height - sy)
                        val cropped = Bitmap.createBitmap(displayBitmap, sx, sy, sw, sh)
                        val maxSide = max(cropped.width, cropped.height)
                        val finalBmp = if (maxSide > 1800) {
                            val scale = 1800f / maxSide.toFloat()
                            Bitmap.createScaledBitmap(
                                cropped,
                                max(1, (cropped.width * scale).toInt()),
                                max(1, (cropped.height * scale).toInt()),
                                true
                            )
                        } else cropped

                        val out = ByteArrayOutputStream()
                        finalBmp.compress(Bitmap.CompressFormat.JPEG, 88, out)
                        onCropped(out.toByteArray())
                    },
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }
}
