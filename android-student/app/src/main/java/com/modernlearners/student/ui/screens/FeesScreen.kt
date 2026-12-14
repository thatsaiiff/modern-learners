package com.modernlearners.student.ui.screens

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.graphics.drawable.toBitmap
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import com.modernlearners.student.ModernLearnersApp
import com.modernlearners.student.data.model.*
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.theme.LocalGlassPalette
import com.modernlearners.student.ui.theme.glassOutlinedTextFieldColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.NumberFormat
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Currency
import java.util.Locale

private fun feeAmount(value: Double, code: String): String =
    NumberFormat.getCurrencyInstance(Locale.forLanguageTag("en-IN")).apply {
        currency = Currency.getInstance(code)
        minimumFractionDigits = 0
    }.format(value)

private fun dueDate(value: String): String = runCatching {
    LocalDate.parse(value.take(10)).format(DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH))
}.getOrDefault(value.take(10))

private fun launchPayment(
    context: Context,
    uri: Uri,
    appPackage: String? = null,
    fallbackUri: Uri? = null
) {
    fun buildIntent(target: Uri) = Intent(Intent.ACTION_VIEW, target).apply {
        if (appPackage != null) setPackage(appPackage)
    }

    if (appPackage == null) {
        val baseIntent = buildIntent(uri)
        if (baseIntent.resolveActivity(context.packageManager) == null) {
            throw IllegalStateException("No UPI payment app is installed on this device.")
        }
        context.startActivity(Intent.createChooser(baseIntent, "Pay with UPI"))
        return
    }

    try {
        context.startActivity(buildIntent(uri))
    } catch (_: ActivityNotFoundException) {
        if (fallbackUri != null && fallbackUri != uri) {
            try {
                context.startActivity(buildIntent(fallbackUri))
                return
            } catch (_: ActivityNotFoundException) {
                // Fall through to user-friendly error below.
            }
        }
        throw IllegalStateException("This payment app isn't installed. Choose another UPI app.")
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FeesScreen() {
    val context = LocalContext.current
    val repo = (context.applicationContext as ModernLearnersApp).repository
    val palette = LocalGlassPalette.current
    val scope = rememberCoroutineScope()
    var overview by remember { mutableStateOf<FeeOverview?>(null) }
    var checkout by remember { mutableStateOf<FeeCheckout?>(null) }
    var selectedMonth by rememberSaveable { mutableStateOf<String?>(null) }
    var selectedReceipt by rememberSaveable { mutableStateOf<String?>(null) }
    var refreshKey by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var message by rememberSaveable { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshError by remember { mutableStateOf<String?>(null) }
    var searchQuery by rememberSaveable { mutableStateOf("") }
    var statusFilter by rememberSaveable { mutableStateOf("ALL") }

    fun act(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = null
        message = null
        scope.launch {
            try {
                block()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                error = failure.message ?: "Please try again."
            } finally {
                busy = false
            }
        }
    }

    val life = (context as? LifecycleOwner)?.lifecycle
    DisposableEffect(life) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) refreshKey++
        }
        life?.addObserver(observer)
        onDispose { life?.removeObserver(observer) }
    }

    LaunchedEffect(refreshKey) {
        loading = true
        refreshError = null
        try {
            val latest = repo.feeOverview()
            overview = latest
            if (selectedMonth != null && latest.cycles.none { it.billingMonth == selectedMonth && it.canPay }) {
                selectedMonth = null
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            refreshError = failure.message ?: "Could not load fees."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(selectedMonth) {
        checkout = null
        val month = selectedMonth ?: return@LaunchedEffect
        try {
            checkout = repo.initiateFee(month)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            error = failure.message ?: "Could not open checkout."
            selectedMonth = null
        }
    }

    val savePdf = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/pdf")) { uri ->
        val receiptId = selectedReceipt
        selectedReceipt = null
        if (uri != null && receiptId != null) act {
            val bytes = repo.downloadReceipt(receiptId)
            withContext(Dispatchers.IO) {
                val output = context.contentResolver.openOutputStream(uri) ?: error("Could not save the file.")
                output.use { it.write(bytes) }
            }
            message = "Receipt saved."
        }
    }

    val data = overview
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            LiquidGlassCard(raised = true, animateSheen = true, cornerRadius = 26.dp, modifier = Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.AccountBalanceWallet, null, tint = palette.brandLight, modifier = Modifier.size(36.dp))
                    Spacer(Modifier.weight(1f))
                    IconButton(onClick = { refreshKey++ }, enabled = !busy && !loading) {
                        Icon(Icons.Rounded.Refresh, "Refresh fees", tint = palette.inkSecondary)
                    }
                }
                Text("Tuition fees", color = palette.inkPrimary, fontSize = 32.sp, fontWeight = FontWeight.Bold, letterSpacing = (-1.2).sp)
                val reviews = data?.cycles?.count { it.status == "SUBMITTED" } ?: 0
                Text(if (reviews > 0) "$reviews awaiting review" else "Monthly payments and receipts", color = palette.inkSecondary)
            }
        }
        if (loading) item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth(), color = palette.brand) }
        (error ?: refreshError ?: message)?.let { detail ->
            item { Text(detail, color = if (error != null || refreshError != null) palette.dangerFg else palette.successFg) }
        }
        if (data != null && (!data.feesActive || !data.hasConfiguredFee || data.cycles.isEmpty())) {
            item { LiquidGlassCard(modifier = Modifier.fillMaxWidth()) {
                Text("No active fee schedule", color = palette.inkPrimary, fontWeight = FontWeight.Bold)
                Text("Your class admin can set the monthly fee.", color = palette.inkSecondary)
            } }
        }
        if (data != null) {
            if (data.cycles.isNotEmpty() || data.receipts.isNotEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = searchQuery,
                            onValueChange = { searchQuery = it.take(64) },
                            placeholder = { Text("Search month, status, or receipt") },
                            leadingIcon = { Icon(Icons.Rounded.Search, null, tint = palette.inkSecondary) },
                            trailingIcon = if (searchQuery.isNotBlank()) {
                                {
                                    IconButton(onClick = { searchQuery = "" }) {
                                        Icon(Icons.Rounded.Close, "Clear search", tint = palette.inkSecondary)
                                    }
                                }
                            } else null,
                            singleLine = true,
                            shape = RoundedCornerShape(18.dp),
                            colors = glassOutlinedTextFieldColors(),
                            modifier = Modifier.fillMaxWidth()
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("ALL" to "All", "DUE" to "Due", "PAID" to "Paid").forEach { (key, label) ->
                                FilterChip(
                                    selected = statusFilter == key,
                                    onClick = { statusFilter = key },
                                    label = { Text(label) }
                                )
                            }
                        }
                    }
                }
            }
            val needle = searchQuery.trim().lowercase(Locale.ENGLISH)
            val filteredCycles = data.cycles.filter { cycle ->
                val matchesFilter = when (statusFilter) {
                    "DUE" -> cycle.canPay || cycle.status == "SUBMITTED"
                    "PAID" -> cycle.status == "VERIFIED"
                    else -> true
                }
                val matchesSearch = needle.isEmpty() ||
                    cycle.label.lowercase(Locale.ENGLISH).contains(needle) ||
                    cycle.billingMonth.lowercase(Locale.ENGLISH).contains(needle) ||
                    cycle.status.lowercase(Locale.ENGLISH).contains(needle) ||
                    (cycle.notes?.lowercase(Locale.ENGLISH)?.contains(needle) == true)
                matchesFilter && matchesSearch
            }
            items(filteredCycles, key = { it.billingMonth }) { cycle ->
                LiquidGlassCard(modifier = Modifier.fillMaxWidth()) {
                    val state = when (cycle.status) {
                        "VERIFIED" -> "Approved"
                        "SUBMITTED" -> "In review"
                        "REJECTED" -> "Rejected"
                        else -> if (cycle.isLate) "Overdue" else "Upcoming"
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(cycle.label, Modifier.weight(1f), fontSize = 18.sp, fontWeight = FontWeight.Bold, color = palette.inkPrimary)
                        GlassPillBadge(state,
                            when (cycle.status) {
                                "VERIFIED" -> palette.successFg
                                "REJECTED" -> palette.dangerFg
                                "SUBMITTED" -> palette.warningFg
                                else -> if (cycle.isLate) palette.dangerFg else palette.brandLight
                            }, palette.cardRaised, palette.cardBorder)
                    }
                    Text("Due ${dueDate(cycle.dueDate)}", color = palette.inkSecondary, fontSize = 14.sp)
                    if (cycle.status == "REJECTED" && !cycle.notes.isNullOrBlank()) Text(cycle.notes, color = palette.dangerFg)
                    if (cycle.canPay) {
                        Spacer(Modifier.height(12.dp))
                        GlassPrimaryButton("View payment options", onClick = { error = null; selectedMonth = cycle.billingMonth }, icon = Icons.Rounded.ArrowForward)
                    }
                }
            }
            val receipts = data.receipts.filter { receipt ->
                receipt.status == "VERIFIED" &&
                    statusFilter != "DUE" &&
                    (needle.isEmpty() ||
                        receipt.label.lowercase(Locale.ENGLISH).contains(needle) ||
                        receipt.receiptNumber.lowercase(Locale.ENGLISH).contains(needle))
            }
            if (filteredCycles.isEmpty() && receipts.isEmpty() && (data.cycles.isNotEmpty() || data.receipts.isNotEmpty())) {
                item {
                    LiquidGlassCard(modifier = Modifier.fillMaxWidth()) {
                        Text("No matching fee records", color = palette.inkPrimary, fontWeight = FontWeight.Bold)
                        Text("Try clearing your search or switching the filter.", color = palette.inkSecondary)
                    }
                }
            }
            if (receipts.isNotEmpty()) item {
                Text("Approved receipts", Modifier.padding(top = 8.dp), fontSize = 21.sp, fontWeight = FontWeight.Bold, color = palette.inkPrimary)
            }
            items(receipts, key = { it.id }) { receipt ->
                LiquidGlassCard(modifier = Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("${receipt.label}  ·  ${feeAmount(receipt.amount, receipt.currency)}", color = palette.inkPrimary, fontWeight = FontWeight.Bold)
                            Text(receipt.receiptNumber, color = palette.inkMuted, fontSize = 12.sp)
                        }
                        IconButton(onClick = {
                            selectedReceipt = receipt.id
                            val safeName = receipt.receiptNumber.replace(Regex("[^A-Za-z0-9-]"), "").ifBlank { "receipt" }
                            savePdf.launch("$safeName.pdf")
                        }, enabled = !busy) { Icon(Icons.Rounded.Download, "Save receipt PDF", tint = palette.brandLight) }
                    }
                }
            }
        }
    }

    if (selectedMonth != null) {
        ModalBottomSheet(onDismissRequest = { if (!busy) selectedMonth = null }, containerColor = palette.dialogBg) {
            val payment = checkout
            if (payment == null) {
                Box(Modifier.fillMaxWidth().height(140.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            } else {
                FeeCheckoutSheet(payment, busy, error,
                    onGateway = { act {
                        val uri = Uri.parse(repo.gatewayCheckout(payment.billingMonth))
                        require(uri.scheme == "https" && !uri.host.isNullOrBlank()) { "Invalid gateway link." }
                        launchPayment(context, uri)
                        selectedMonth = null
                    } },
                    onApp = { targetUrl, appPackage ->
                        act {
                            val primary = Uri.parse(targetUrl)
                            val fallback = Uri.parse(payment.upiUrl)
                            launchPayment(context, primary, appPackage, fallback)
                        }
                    },
                    onReport = { method, reference -> act {
                        repo.reportFee(payment.billingMonth, method, reference)
                        selectedMonth = null
                        refreshKey++
                        message = "Payment submitted for admin review."
                    } })
            }
        }
    }
}

private data class PaymentApp(val name: String, val appPackage: String, val pickUrl: (FeeCheckout) -> String)

private val paymentApps = listOf(
    PaymentApp("PhonePe", "com.phonepe.app") { it.phonePeUrl?.takeIf(String::isNotBlank) ?: it.upiUrl },
    PaymentApp("Google Pay", "com.google.android.apps.nbu.paisa.user") { it.gpayUrl?.takeIf(String::isNotBlank) ?: it.upiUrl }
)

@Composable
private fun FeeCheckoutSheet(
    fee: FeeCheckout, busy: Boolean, error: String?,
    onGateway: () -> Unit, onApp: (String, String?) -> Unit, onReport: (String, String) -> Unit
) {
    val p = LocalGlassPalette.current
    val context = LocalContext.current
    var method by rememberSaveable(fee.billingMonth) { mutableStateOf("UPI") }
    var reference by rememberSaveable(fee.billingMonth) { mutableStateOf("") }
    var cash by rememberSaveable(fee.billingMonth) { mutableStateOf(false) }
    var copiedUpi by remember(fee.billingMonth) { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)) {
        val dueLabel = fee.dueDate?.takeIf(String::isNotBlank)?.let { " · Due ${dueDate(it)}" }.orEmpty()
        Text("${fee.label}$dueLabel", color = p.inkSecondary, fontWeight = FontWeight.SemiBold)
        Text("••••", fontSize = 40.sp, fontWeight = FontWeight.Bold, color = p.inkPrimary, letterSpacing = 4.sp)
        Text("Amount shown in Google Pay / PhonePe / UPI app", color = p.inkMuted, fontSize = 12.sp)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("${fee.payeeName}  ·  ${fee.upiId}", color = p.inkSecondary, fontSize = 14.sp, modifier = Modifier.weight(1f))
            IconButton(
                onClick = {
                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                    cm?.setPrimaryClip(ClipData.newPlainText("UPI ID", fee.upiId))
                    copiedUpi = true
                },
                modifier = Modifier.size(32.dp)
            ) {
                Icon(
                    if (copiedUpi) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                    contentDescription = "Copy UPI ID",
                    tint = if (copiedUpi) p.successFg else p.brandLight,
                    modifier = Modifier.size(16.dp)
                )
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = !cash, onClick = { cash = false }, label = { Text("Pay by UPI") }, enabled = !busy)
            FilterChip(selected = cash, onClick = { cash = true }, label = { Text("Paid by cash") }, enabled = !busy)
        }
        error?.let { Text(it, color = p.dangerFg) }
        when {
            cash -> {
                Text("If you handed this amount to your class admin today, report it here. Your receipt appears after approval.", color = p.inkSecondary)
                GlassPrimaryButton("I paid cash today", { onReport("Cash", "") }, Modifier.fillMaxWidth(), loading = busy, icon = Icons.Rounded.Payments)
            }
            else -> {
                if (fee.gatewayEnabled) {
                    GlassPrimaryButton("Pay with automatic verification", onGateway, Modifier.fillMaxWidth(), loading = busy, icon = Icons.Rounded.Verified)
                    Text("Direct UPI payments below are reviewed by your admin.", color = p.inkMuted, fontSize = 13.sp)
                }
                paymentApps.forEach { app ->
                    val logo = remember(app.appPackage) {
                        runCatching { context.packageManager.getApplicationIcon(app.appPackage).toBitmap(80, 80).asImageBitmap() }.getOrNull()
                    }
                    LiquidGlassCard(modifier = Modifier.fillMaxWidth(), cornerRadius = 16.dp, contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)) {
                        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(enabled = !busy) {
                            method = app.name
                            onApp(app.pickUrl(fee), app.appPackage)
                        }, verticalAlignment = Alignment.CenterVertically) {
                            if (logo != null) Image(logo, null, Modifier.size(30.dp))
                            else Icon(Icons.Rounded.AccountBalanceWallet, null, tint = p.brandLight)
                            Spacer(Modifier.width(12.dp))
                            Text("Pay with ${app.name}", Modifier.weight(1f), color = p.inkPrimary, fontWeight = FontWeight.SemiBold)
                            Icon(Icons.Rounded.NorthEast, null, tint = p.inkMuted, modifier = Modifier.size(18.dp))
                        }
                    }
                }
                TextButton(onClick = { method = "UPI"; onApp(fee.upiUrl, null) }, enabled = !busy) { Text("Choose another UPI app") }
                HorizontalDivider(color = p.cardBorder)
                Text("Already paid by UPI?", color = p.inkPrimary, fontWeight = FontWeight.Bold)
                OutlinedTextField(value = reference, onValueChange = { reference = it.take(100) }, label = { Text("UTR / reference (optional)") },
                    modifier = Modifier.fillMaxWidth(), singleLine = true, colors = glassOutlinedTextFieldColors())
                GlassPrimaryButton("Submit for review", { onReport(method, reference) }, Modifier.fillMaxWidth(), loading = busy)
            }
        }
        Spacer(Modifier.height(12.dp))
    }
}
