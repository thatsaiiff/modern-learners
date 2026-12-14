package com.modernlearners.student.data.model

import kotlinx.serialization.Serializable

@Serializable
data class FeeOverviewResponse(val overview: FeeOverview)

@Serializable
data class FeeOverview(
    val feesActive: Boolean,
    val hasConfiguredFee: Boolean,
    val feeStartDate: String? = null,
    val cycles: List<FeeCycle>,
    val receipts: List<FeeReceipt>
)

@Serializable
data class FeeCycle(
    val billingMonth: String,
    val label: String,
    val dueDate: String,
    val status: String,
    val canPay: Boolean,
    val isLate: Boolean,
    val paymentMethod: String? = null,
    val notes: String? = null
)

@Serializable
data class FeeReceipt(
    val id: String,
    val receiptNumber: String,
    val label: String,
    val amount: Double,
    val currency: String,
    val status: String
)

@Serializable
data class FeeInitiationResponse(val payment: FeeCheckout)

@Serializable
data class FeeCheckout(
    val billingMonth: String,
    val label: String,
    val dueDate: String? = null,
    val isLate: Boolean = false,
    val amount: Double,
    val currency: String,
    val payeeName: String,
    val upiId: String,
    val upiUrl: String,
    val gpayUrl: String? = null,
    val phonePeUrl: String? = null,
    val qrCodeDataUrl: String? = null,
    val gatewayEnabled: Boolean = false
)

@Serializable
data class FeeGatewayResponse(val checkoutUrl: String)
