package com.modernlearners.student.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.LockReset
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.modernlearners.student.data.model.StudentProfileStateResponse
import com.modernlearners.student.data.model.StudentSession
import com.modernlearners.student.ui.components.GlassPillBadge
import com.modernlearners.student.ui.components.GlassPrimaryButton
import com.modernlearners.student.ui.components.GlassSecondaryButton
import com.modernlearners.student.ui.components.LiquidGlassCard
import com.modernlearners.student.ui.theme.LocalGlassPalette
import com.modernlearners.student.ui.theme.glassOutlinedTextFieldColors

@Composable
fun ProfilePinDialog(
    session: StudentSession,
    profileState: StudentProfileStateResponse?,
    isBusy: Boolean,
    onDismiss: () -> Unit,
    onSaveProfile: (name: String, phone: String, email: String) -> Unit,
    onChangePin: (oldPin: String, newPin: String) -> Unit
) {
    val p = LocalGlassPalette.current
    val student = profileState?.student

    var name by remember(student?.name) { mutableStateOf(student?.name ?: session.name) }
    var phone by remember(student?.phone) { mutableStateOf(student?.phone.orEmpty()) }
    var email by remember(student?.email) { mutableStateOf(student?.email.orEmpty()) }
    var oldPin by remember { mutableStateOf("") }
    var newPin by remember { mutableStateOf("") }

    Dialog(onDismissRequest = onDismiss) {
        LiquidGlassCard(
            raised = true,
            cornerRadius = 24.dp,
            tintBg = p.dialogBg,
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Profile & Security PIN", color = p.inkPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                GlassPillBadge(
                    text = if (profileState?.autoApprove != false) "AUTO-APPROVED" else "ADMIN REVIEW",
                    fg = p.successFg,
                    bg = p.successBg,
                    border = p.successBorder
                )
            }
            Text("Roll ${session.rollNumber} · ${session.studentCode}", color = p.inkMuted, fontSize = 12.sp)
            Spacer(Modifier.height(14.dp))

            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Full Name") },
                singleLine = true,
                colors = glassOutlinedTextFieldColors(),
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = phone,
                onValueChange = { phone = it },
                label = { Text("Mobile (WhatsApp alerts)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                singleLine = true,
                colors = glassOutlinedTextFieldColors(),
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Email Address") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                singleLine = true,
                colors = glassOutlinedTextFieldColors(),
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(12.dp))
            GlassPrimaryButton(
                text = "Save Contact Details",
                icon = Icons.Rounded.Person,
                loading = isBusy,
                enabled = name.trim().length >= 2,
                onClick = { onSaveProfile(name, phone, email) },
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(Modifier.height(18.dp))
            HorizontalDivider(color = p.cardBorder)
            Spacer(Modifier.height(14.dp))

            Text("Change 4-Digit Login PIN", color = p.inkPrimary, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = oldPin,
                    onValueChange = { oldPin = it.filter(Char::isDigit).take(4) },
                    label = { Text("Old PIN") },
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    singleLine = true,
                    colors = glassOutlinedTextFieldColors(),
                    modifier = Modifier.weight(1f)
                )
                OutlinedTextField(
                    value = newPin,
                    onValueChange = { newPin = it.filter(Char::isDigit).take(4) },
                    label = { Text("New PIN") },
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    singleLine = true,
                    colors = glassOutlinedTextFieldColors(),
                    modifier = Modifier.weight(1f)
                )
            }
            Spacer(Modifier.height(12.dp))
            GlassPrimaryButton(
                text = "Update 4-Digit PIN",
                icon = Icons.Rounded.LockReset,
                loading = isBusy,
                enabled = oldPin.length == 4 && newPin.length == 4 && oldPin != newPin,
                onClick = { onChangePin(oldPin, newPin) },
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            GlassSecondaryButton(
                text = "Close",
                onClick = onDismiss,
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}
