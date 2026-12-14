package com.modernlearners.student.ui.screens

import android.content.Context
import android.graphics.Color as AndroidColor
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.data.model.LeaderboardData
import com.modernlearners.student.data.model.ReportCardData
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette
import java.io.FileOutputStream

@Composable
fun LeaderboardScreen(
    leaderboard: LeaderboardData?,
    selectedType: String,
    onChangeType: (String) -> Unit
) {
    val p = LocalGlassPalette.current
    val entries = leaderboard?.entries.orEmpty()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            LiquidGlassCard(raised = true) {
                Text("Academy Leaderboard", color = p.inkPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                Spacer(modifier = Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        "AVERAGE_PERCENTAGE" to "Average %",
                        "PASS_RATE" to "Pass Rate",
                        "TOTAL_MARKS" to "Total Marks"
                    ).forEach { (key, label) ->
                        FilterChip(
                            selected = selectedType == key,
                            onClick = { onChangeType(key) },
                            label = { Text(label, fontSize = 11.sp) }
                        )
                    }
                }
                leaderboard?.myPosition?.let { me ->
                    Spacer(modifier = Modifier.height(8.dp))
                    GlassPillBadge(
                        text = "Your Rank: #${me.rank} • ${me.primaryValue}",
                        fg = p.brandLight,
                        bg = p.brandBg,
                        border = p.brandBorder,
                        icon = Icons.Rounded.EmojiEvents
                    )
                }
            }
        }

        itemsIndexed(entries, key = { idx, row -> "lb_${idx}_${row.rank}_${row.studentCode}" }) { _, row ->
            LiquidGlassCard(
                tintBg = if (row.isSelf) p.brandBg else p.cardSurface,
                tintBorder = if (row.isSelf) p.brandBorder else p.cardBorder
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = "#${row.rank}",
                            color = if (row.rank <= 3) p.warningFg else p.inkMuted,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 18.sp
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column {
                            Text(
                                text = if (row.isSelf) "${row.name} (You)" else row.name,
                                color = p.inkPrimary,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 14.sp
                            )
                            Text(
                                text = "${row.className} • ${row.eligibleTestsCount} tests",
                                color = p.inkMuted,
                                fontSize = 11.sp
                            )
                        }
                    }
                    Text(
                        text = if (selectedType == "TOTAL_MARKS") "${row.totalMarks}" else "${row.primaryValue}%",
                        color = p.brandLight,
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp
                    )
                }
            }
        }
    }
}

@Composable
fun ReportCardScreen(reportCard: ReportCardData?) {
    val p = LocalGlassPalette.current
    val ctx = LocalContext.current

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        if (reportCard == null) {
            item {
                LiquidGlassCard {
                    Text("Loading Academic Report Card...", color = p.inkMuted)
                }
            }
        } else {
            item {
                LiquidGlassCard(raised = true) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(reportCard.academy.reportTitle, color = p.inkPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                            Text(
                                "${reportCard.student.name} • ${reportCard.student.className} (${reportCard.student.sessionName})",
                                color = p.inkMuted,
                                fontSize = 12.sp
                            )
                        }
                        GlassPrimaryButton(
                            text = "Print PDF",
                            icon = Icons.Rounded.Print,
                            onClick = { printReportCardPdf(ctx, reportCard) }
                        )
                    }
                    Spacer(modifier = Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StatMetricTile(
                            label = "Overall Avg",
                            value = reportCard.performanceSummary.overallAverage?.let { "$it%" } ?: "N/A",
                            accent = p.brandLight,
                            modifier = Modifier.weight(1f)
                        )
                        StatMetricTile(
                            label = "Attendance",
                            value = "${reportCard.attendanceSummary.attendancePercentage}%",
                            accent = p.successFg,
                            modifier = Modifier.weight(1f)
                        )
                        StatMetricTile(
                            label = "Grade",
                            value = reportCard.performanceSummary.resolvedGrade,
                            accent = p.warningFg,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }

            if (reportCard.subjectBreakdown.isNotEmpty()) {
                item {
                    Text("Subject Wise Performance", color = p.inkPrimary, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                }
                itemsIndexed(reportCard.subjectBreakdown, key = { idx, s -> "rc_${idx}_${s.code}" }) { _, row ->
                    LiquidGlassCard {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Column {
                                Text(row.name, color = p.inkPrimary, fontWeight = FontWeight.Bold)
                                Text("${row.testsCount} tests • Highest ${row.highestScore}%", color = p.inkMuted, fontSize = 11.sp)
                            }
                            GlassPillBadge(
                                text = "${row.averagePercentage}% • ${row.grade}",
                                fg = p.brandLight,
                                bg = p.brandBg,
                                border = p.brandBorder
                            )
                        }
                    }
                }
            }

            reportCard.teacherRemark?.let { tr ->
                item {
                    LiquidGlassCard(tintBg = p.brandBg, tintBorder = p.brandBorder) {
                        Text("Teacher Remark", color = p.brandLight, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(tr.remark, color = p.inkPrimary, fontSize = 14.sp)
                    }
                }
            }
        }
    }
}

private fun printReportCardPdf(context: Context, card: ReportCardData) {
    val pm = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager ?: return
    pm.print("Mindora_ReportCard_${card.student.rollNumber}", object : PrintDocumentAdapter() {
        override fun onLayout(
            oldAttributes: PrintAttributes?,
            newAttributes: PrintAttributes?,
            cancellationSignal: CancellationSignal?,
            callback: LayoutResultCallback,
            extras: Bundle?
        ) {
            if (cancellationSignal?.isCanceled == true) {
                callback.onLayoutCancelled()
                return
            }
            val info = PrintDocumentInfo.Builder("report_card_${card.student.rollNumber}.pdf")
                .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                .setPageCount(1)
                .build()
            callback.onLayoutFinished(info, true)
        }

        override fun onWrite(
            pages: Array<out PageRange>?,
            destination: ParcelFileDescriptor,
            cancellationSignal: CancellationSignal?,
            callback: WriteResultCallback
        ) {
            val doc = PdfDocument()
            val pageInfo = PdfDocument.PageInfo.Builder(595, 842, 1).create()
            val page = doc.startPage(pageInfo)
            val canvas = page.canvas

            val titlePaint = Paint().apply {
                color = AndroidColor.rgb(67, 56, 202)
                textSize = 20f
                isFakeBoldText = true
            }
            val bodyPaint = Paint().apply {
                color = AndroidColor.BLACK
                textSize = 12f
            }

            var y = 60f
            canvas.drawText("${card.academy.name} — ${card.academy.reportTitle}", 40f, y, titlePaint)
            y += 28f
            canvas.drawText("Student: ${card.student.name} | Roll: ${card.student.rollNumber} | ${card.student.className}", 40f, y, bodyPaint)
            y += 22f
            canvas.drawText(
                "Average: ${card.performanceSummary.overallAverage ?: 0}% | Grade: ${card.performanceSummary.resolvedGrade} | Attendance: ${card.attendanceSummary.attendancePercentage}%",
                40f,
                y,
                bodyPaint
            )
            y += 32f

            card.subjectBreakdown.forEach { s ->
                canvas.drawText("${s.name}: ${s.averagePercentage}% (Grade ${s.grade}, ${s.testsCount} tests)", 40f, y, bodyPaint)
                y += 20f
            }
            card.teacherRemark?.let { tr ->
                y += 16f
                canvas.drawText("Teacher Remark: ${tr.remark}", 40f, y, bodyPaint)
            }

            doc.finishPage(page)
            FileOutputStream(destination.fileDescriptor).use { out -> doc.writeTo(out) }
            doc.close()
            callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
        }
    }, null)
}
