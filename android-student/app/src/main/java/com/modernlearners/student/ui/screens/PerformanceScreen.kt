package com.modernlearners.student.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.data.model.StudentAnalyticsData
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette

@Composable
fun PerformanceScreen(analytics: StudentAnalyticsData?) {
    val p = LocalGlassPalette.current
    val summary = analytics?.summary
    val trend = analytics?.performanceTrend.orEmpty()
    val subjects = analytics?.subjectPerformance.orEmpty()
    val weakTopics = analytics?.weakTopics.orEmpty()
    val alerts = analytics?.needsAttentionAlerts.orEmpty()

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
                    Text("Performance Intelligence", color = p.inkPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    GlassPillBadge(
                        text = summary?.trendDirection ?: "STABLE",
                        fg = p.brandLight,
                        bg = p.brandBg,
                        border = p.brandBorder
                    )
                }
                Spacer(modifier = Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    StatMetricTile(
                        label = "Avg %",
                        value = summary?.overallAverage?.let { "$it%" } ?: "N/A",
                        accent = p.brandLight,
                        modifier = Modifier.weight(1f)
                    )
                    StatMetricTile(
                        label = "Pass Rate",
                        value = summary?.passRate?.let { "$it%" } ?: "N/A",
                        accent = p.successFg,
                        modifier = Modifier.weight(1f)
                    )
                    StatMetricTile(
                        label = "Grade",
                        value = summary?.currentGrade ?: "N/A",
                        accent = p.warningFg,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }

        if (alerts.isNotEmpty()) {
            itemsIndexed(alerts, key = { idx, a -> "al_${idx}_${a.code}" }) { _, alert ->
                LiquidGlassCard(tintBg = p.warningBg, tintBorder = p.warningBorder) {
                    Text(alert.title, color = p.warningFg, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(alert.detail, color = p.inkSecondary, fontSize = 12.sp)
                }
            }
        }

        // Native Canvas Score Trend Chart
        if (trend.size >= 2) {
            item {
                LiquidGlassCard {
                    Text("Score Trajectory (%)", color = p.inkPrimary, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Spacer(modifier = Modifier.height(12.dp))
                    Canvas(modifier = Modifier.fillMaxWidth().height(140.dp)) {
                        val w = size.width
                        val h = size.height
                        val pts = trend.mapIndexed { idx, pt ->
                            val x = if (trend.size == 1) w / 2f else (idx.toFloat() / (trend.size - 1)) * (w - 24f) + 12f
                            val y = h - ((pt.percentage.toFloat().coerceIn(0f, 100f) / 100f) * (h - 24f) + 12f)
                            Offset(x, y)
                        }
                        val path = Path().apply {
                            pts.forEachIndexed { idx, off ->
                                if (idx == 0) moveTo(off.x, off.y) else lineTo(off.x, off.y)
                            }
                        }
                        drawPath(path, color = p.brand, style = Stroke(width = 4.dp.toPx(), cap = StrokeCap.Round))
                        pts.forEach { pt ->
                            drawCircle(color = p.brandLight, radius = 5.dp.toPx(), center = pt)
                        }
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "${trend.first().examTitle} -> ${trend.last().examTitle}",
                        color = p.inkMuted,
                        fontSize = 11.sp
                    )
                }
            }
        }

        if (subjects.isNotEmpty()) {
            item {
                Text("Subject Breakdown", color = p.inkPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            }
            itemsIndexed(subjects, key = { idx, s -> "sub_${idx}_${s.code}" }) { _, sub ->
                LiquidGlassCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(sub.name, color = p.inkPrimary, fontWeight = FontWeight.SemiBold)
                        Text("${sub.average}% (${sub.testCount} tests)", color = p.brandLight, fontWeight = FontWeight.Bold)
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    LinearProgressIndicator(
                        progress = { (sub.average.toFloat() / 100f).coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth().height(7.dp),
                        color = p.brand,
                        trackColor = p.cardBorder
                    )
                }
            }
        }

        if (weakTopics.isNotEmpty()) {
            item {
                Text("Topics Needing Practice", color = p.inkPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            }
            itemsIndexed(weakTopics, key = { idx, w -> "wt_${idx}_${w.topic}" }) { _, wt ->
                LiquidGlassCard(tintBg = p.dangerBg, tintBorder = p.dangerBorder) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text(wt.topic, color = p.inkPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            Text("${wt.subjectName} • ${wt.correct}/${wt.totalQuestions} correct", color = p.inkMuted, fontSize = 11.sp)
                        }
                        Text("${wt.accuracy}%", color = p.dangerFg, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}
