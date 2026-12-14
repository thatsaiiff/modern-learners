package com.modernlearners.student.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.HowToReg
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.modernlearners.student.data.model.AttendanceResponse
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette

@Composable
fun AttendanceScreen(
    attendance: AttendanceResponse?,
    isCheckingIn: Boolean,
    onSelfCheckIn: () -> Unit
) {
    val p = LocalGlassPalette.current
    val data = attendance?.resolvedData
    val summary = data?.summary
    val active = data?.activeCheckInSession
    val todayRecord = data?.todayRecord
    val canSelfCheckIn = data?.selfCheckInAvailable == true || active != null
    val todayLabel = data?.todayKey?.takeIf { it.isNotBlank() } ?: "Today"
    val records = data?.recentRecords.orEmpty()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            LiquidGlassCard(raised = true) {
                Text("Attendance Record", color = p.inkPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                Spacer(modifier = Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    StatMetricTile(
                        label = "Rate",
                        value = "${summary?.attendancePercentage ?: 100.0}%",
                        accent = if (summary?.isLowAttendance == true) p.dangerFg else p.successFg,
                        modifier = Modifier.weight(1f)
                    )
                    StatMetricTile(
                        label = "Present",
                        value = "${summary?.presentCount ?: 0}",
                        accent = p.brandLight,
                        modifier = Modifier.weight(1f)
                    )
                    StatMetricTile(
                        label = "Absent",
                        value = "${summary?.absentCount ?: 0}",
                        accent = p.warningFg,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }

        if (todayRecord != null) {
            item {
                LiquidGlassCard(
                    tintBg = p.successBg,
                    tintBorder = p.successBorder
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = p.successFg)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Today's Attendance Marked (${todayRecord.status})",
                            color = p.successFg,
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp
                        )
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = todayRecord.sessionTitle?.takeIf { it.isNotBlank() } ?: "Daily Self Check-In ($todayLabel)",
                        color = p.inkSecondary,
                        fontSize = 12.sp
                    )
                }
            }
        } else if (canSelfCheckIn) {
            item {
                LiquidGlassCard(
                    tintBg = p.successBg,
                    tintBorder = p.successBorder
                ) {
                    Text(
                        text = active?.let { "Live Check-In Open: ${it.title}" }
                            ?: "Daily Self Check-In ($todayLabel)",
                        color = p.successFg,
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = active?.let { "Ends: ${it.endTime.take(16).replace("T", " ")}" }
                            ?: "Tap below to mark yourself Present for today's class. Teacher can review anytime.",
                        color = p.inkSecondary,
                        fontSize = 12.sp
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                    GlassPrimaryButton(
                        text = "Mark Present Now",
                        icon = Icons.Rounded.HowToReg,
                        loading = isCheckingIn,
                        onClick = onSelfCheckIn,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        }

        item {
            Text("Session History (${records.size})", color = p.inkPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }

        if (records.isEmpty()) {
            item {
                LiquidGlassCard {
                    Text("No attendance records recorded yet.", color = p.inkMuted, fontSize = 13.sp)
                }
            }
        } else {
            itemsIndexed(records, key = { idx, rec -> "att_${idx}_${rec.id}" }) { _, rec ->
                val isPresent = rec.status == "PRESENT" || rec.status == "LATE"
                LiquidGlassCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(rec.sessionTitle, color = p.inkPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            Text("${rec.className} • ${rec.date.take(10)}", color = p.inkMuted, fontSize = 11.sp)
                        }
                        GlassPillBadge(
                            text = rec.status,
                            fg = if (isPresent) p.successFg else p.dangerFg,
                            bg = if (isPresent) p.successBg else p.dangerBg,
                            border = if (isPresent) p.successBorder else p.dangerBorder,
                            icon = if (isPresent) Icons.Rounded.CheckCircle else null
                        )
                    }
                }
            }
        }
    }
}
