package com.modernlearners.student.data.network

import android.content.SharedPreferences
import com.modernlearners.student.data.crypto.AuthTransportCrypto
import com.modernlearners.student.data.model.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

class ApiException(message: String, val code: Int = 400) : Exception(message)

class ModernLearnersRepository(
    private val baseUrl: String,
    private val cookieJar: PersistentCookieJar,
    private val prefs: SharedPreferences
) {
    val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    private val client: OkHttpClient = OkHttpClient.Builder()
        .cookieJar(cookieJar)
        .connectTimeout(25, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .build()

    fun getSavedDarkMode(): Boolean = prefs.getBoolean("dark_mode", true)

    fun setSavedDarkMode(isDark: Boolean) {
        prefs.edit().putBoolean("dark_mode", isDark).apply()
    }

    fun getSavedRollNumber(): String = prefs.getString("last_roll_number", "") ?: ""

    private fun saveRollNumber(roll: String) {
        prefs.edit().putString("last_roll_number", roll.trim()).apply()
    }

    // ==================== AUTH ====================

    suspend fun getSession(): StudentSession? = withContext(Dispatchers.IO) {
        val req = Request.Builder().url("$baseUrl/api/auth/me").get().build()
        client.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            if (!res.isSuccessful) return@withContext null
            val parsed = runCatching { json.decodeFromString<MeResponse>(raw) }.getOrNull()
            if (parsed?.success == true && parsed.session?.role == "STUDENT") {
                parsed.session
            } else {
                null
            }
        }
    }

    suspend fun loginStudent(rollNumber: String, pin: String): StudentSession = withContext(Dispatchers.IO) {
        val trimmedRoll = rollNumber.trim()
        val keyReq = Request.Builder()
            .url("$baseUrl/api/auth/student/login")
            .header("Cache-Control", "no-store")
            .get()
            .build()
        val keyBody = client.newCall(keyReq).execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) throw ApiException("Could not initialize secure key exchange.", res.code)
            json.decodeFromString<PublicKeyResponse>(text)
        }
        if (!keyBody.success || keyBody.publicKey.isBlank()) {
            throw ApiException(keyBody.error ?: "Transport public key unavailable.")
        }

        val encryptedPayload = AuthTransportCrypto.encryptCredentials(
            publicKeyPem = keyBody.publicKey,
            rollNumber = trimmedRoll,
            pin = pin.trim()
        )
        val reqBodyJson = buildJsonObject {
            put("encryptedPayload", encryptedPayload)
            put("algorithm", AuthTransportCrypto.ALGORITHM)
        }.toString()

        val loginReq = Request.Builder()
            .url("$baseUrl/api/auth/student/login")
            .post(reqBodyJson.toRequestBody(jsonMediaType))
            .build()

        client.newCall(loginReq).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            val parsed = json.decodeFromString<StudentLoginResponse>(raw)
            if (!res.isSuccessful || !parsed.success || parsed.student == null) {
                throw ApiException(parsed.error ?: "Invalid roll number or 4-digit PIN.", res.code)
            }
            saveRollNumber(trimmedRoll)
            parsed.student
        }
    }

    suspend fun logout() = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/auth/logout")
            .post("{}".toRequestBody(jsonMediaType))
            .build()
        runCatching { client.newCall(req).execute().close() }
        cookieJar.clear()
    }

    // ==================== EXAMS ====================

    suspend fun fetchExams(): StudentExamsResponse = getDecoded("/api/student/exams")

    suspend fun startOrResumeExam(examId: String): AttemptDeliveryData {
        val res: AttemptDeliveryResponse = postJson("/api/student/exams/$examId/start", "{}")
        return res.data ?: throw ApiException(res.error ?: "Could not load exam attempt.")
    }

    suspend fun saveExamAnswer(
        attemptId: String,
        questionId: String,
        selectedOptions: List<String>? = null,
        answerText: String? = null,
        numericAnswer: Double? = null
    ): GenericSuccessResponse {
        val body = buildJsonObject {
            put("questionId", questionId)
            if (selectedOptions != null) {
                put("selectedOptions", JsonArray(selectedOptions.map { kotlinx.serialization.json.JsonPrimitive(it) }))
            }
            if (answerText != null) put("answerText", answerText)
            if (numericAnswer != null) put("numericAnswer", numericAnswer)
        }.toString()
        return putJson("/api/student/attempts/$attemptId/answers", body)
    }

    suspend fun uploadHandwrittenAnswer(
        attemptId: String,
        questionId: String,
        fileName: String,
        mimeType: String,
        bytes: ByteArray
    ): GenericSuccessResponse = withContext(Dispatchers.IO) {
        val body = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart(
                "file",
                fileName,
                bytes.toRequestBody(mimeType.toMediaType())
            )
            .build()

        val uploadReq = Request.Builder()
            .url("$baseUrl/api/student/attempts/$attemptId/$questionId/upload")
            .post(body)
            .build()

        client.newCall(uploadReq).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            val parsed = runCatching { json.decodeFromString<GenericSuccessResponse>(raw) }.getOrNull()
            if (!res.isSuccessful || parsed?.success != true) {
                throw ApiException(parsed?.error ?: "Upload failed (${res.code})", res.code)
            }
            parsed
        }
    }

    suspend fun submitExamAttempt(attemptId: String): SubmitExamOutcome {
        val res: SubmitExamResponse = postJson("/api/student/attempts/$attemptId/submit", "{}")
        return res.data ?: throw ApiException(res.error ?: "Could not submit exam.")
    }

    // ==================== RESULTS & RETAKES ====================

    suspend fun fetchResults(): List<StudentResultSummary> {
        val res: StudentResultsResponse = getDecoded("/api/student/results")
        return res.results
    }

    suspend fun fetchResultDetail(resultId: String): ResultDetailData {
        val res: ResultDetailResponse = getDecoded("/api/results/$resultId")
        return res.data ?: throw ApiException(res.error ?: "Result not found.")
    }

    suspend fun requestRetake(examId: String, reason: String): GenericSuccessResponse {
        val body = buildJsonObject {
            put("examId", examId)
            put("reason", reason.trim())
        }.toString()
        return postJson("/api/student/retakes/request", body)
    }

    // ==================== PRACTICE ====================

    suspend fun fetchCompletedSyllabusTopics(): List<CompletedSyllabusTopicItem> {
        val res: PracticeSyllabusTopicsResponse = getDecoded("/api/practice/syllabus-topics")
        return res.topics
    }

    suspend fun fetchMyPracticePapers(): List<PracticePaperSummary> {
        val res: PracticePapersResponse = getDecoded("/api/practice/papers")
        return res.papers
    }

    suspend fun fetchClassSharedPracticePapers(): List<PracticePaperSummary> {
        val res: PracticePapersResponse = getDecoded("/api/practice/papers/class-shared")
        return res.papers
    }

    suspend fun generatePracticePaper(
        chapterTitle: String,
        subjectName: String?,
        topicId: String?,
        questionCount: Int,
        durationMinutes: Int,
        studentPrompt: String?,
        shareWithClass: Boolean,
        referenceFileName: String? = null,
        referenceMimeType: String? = null,
        referenceBytes: ByteArray? = null
    ): GeneratePracticePaperResponse = withContext(Dispatchers.IO) {
        if (referenceBytes != null && referenceFileName != null && referenceMimeType != null) {
            val form = MultipartBody.Builder().setType(MultipartBody.FORM)
                .addFormDataPart("chapterTitle", chapterTitle.trim())
                .addFormDataPart("questionCount", questionCount.toString())
                .addFormDataPart("durationMinutes", durationMinutes.toString())
                .addFormDataPart("shareWithClass", shareWithClass.toString())
                .apply {
                    if (!subjectName.isNullOrBlank()) addFormDataPart("subjectName", subjectName.trim())
                    if (!topicId.isNullOrBlank()) addFormDataPart("topicId", topicId)
                    if (!studentPrompt.isNullOrBlank()) addFormDataPart("studentPrompt", studentPrompt.trim())
                    addFormDataPart("referenceFile", referenceFileName, referenceBytes.toRequestBody(referenceMimeType.toMediaType()))
                }
                .build()
            val req = Request.Builder().url("$baseUrl/api/practice/generate").post(form).build()
            client.newCall(req).execute().use { res ->
                val raw = res.body?.string().orEmpty()
                val parsed = json.decodeFromString<GeneratePracticePaperResponse>(raw)
                if (!res.isSuccessful || !parsed.success) {
                    throw ApiException(parsed.error ?: "Could not generate practice paper.", res.code)
                }
                parsed
            }
        } else {
            val body = buildJsonObject {
                put("chapterTitle", chapterTitle.trim())
                if (!subjectName.isNullOrBlank()) put("subjectName", subjectName.trim())
                if (!topicId.isNullOrBlank()) put("topicId", topicId)
                put("questionCount", questionCount)
                put("durationMinutes", durationMinutes)
                if (!studentPrompt.isNullOrBlank()) put("studentPrompt", studentPrompt.trim())
                put("shareWithClass", shareWithClass)
            }.toString()
            postJson("/api/practice/generate", body)
        }
    }

    suspend fun importPracticePaperHtml(htmlContent: String): PracticePapersResponse {
        val body = buildJsonObject { put("htmlContent", htmlContent) }.toString()
        return postJson("/api/practice/papers", body)
    }

    suspend fun togglePracticeVisibility(paperId: String, visibility: String): GenericSuccessResponse {
        val body = buildJsonObject { put("visibility", visibility) }.toString()
        return patchJson("/api/practice/papers/$paperId/visibility", body)
    }

    suspend fun startPracticeAttempt(paperId: String): String {
        val body = buildJsonObject { put("paperId", paperId) }.toString()
        val res: StartPracticeAttemptResponse = postJson("/api/practice/attempts", body)
        return res.attempt?.id ?: throw ApiException(res.error ?: "Failed to start practice session.")
    }

    suspend fun fetchPracticeAttempt(attemptId: String): PracticeAttemptPayloadResponse =
        getDecoded("/api/practice/attempts/$attemptId")

    suspend fun savePracticeAnswer(
        attemptId: String,
        questionIndex: Int,
        selectedOptions: List<String>? = null,
        answerText: String? = null,
        numericAnswer: Double? = null
    ): GenericSuccessResponse {
        val body = buildJsonObject {
            put("questionIndex", questionIndex)
            if (selectedOptions != null) {
                put("selectedOptions", JsonArray(selectedOptions.map { kotlinx.serialization.json.JsonPrimitive(it) }))
            }
            if (answerText != null) put("answerText", answerText)
            if (numericAnswer != null) put("numericAnswer", numericAnswer)
        }.toString()
        return postJson("/api/practice/attempts/$attemptId/answers", body)
    }

    suspend fun submitPracticeAttempt(attemptId: String): PracticeSubmitResponse =
        postJson("/api/practice/attempts/$attemptId/submit", "{}")

    suspend fun fetchPracticeResult(resultId: String): PracticeResultDetailResponse =
        getDecoded("/api/practice/results/$resultId")

    // ==================== SYLLABUS ====================

    suspend fun fetchSyllabusOverview(): SyllabusOverviewResponse = getDecoded("/api/student/syllabus")

    suspend fun createSyllabusPlan(
        title: String,
        subjectName: String,
        rawTopicsText: String,
        dailyMinutes: Int,
        examTargetDate: String? = null
    ): GenericSuccessResponse {
        val body = buildJsonObject {
            put("title", title.trim())
            put("subjectName", subjectName.trim())
            put("syllabusText", rawTopicsText)
            put("dailyMinutes", dailyMinutes)
            if (!examTargetDate.isNullOrBlank()) put("examTargetDate", examTargetDate.trim())
        }.toString()
        return postJson("/api/student/syllabus", body)
    }

    suspend fun updateSyllabusTopic(
        topicId: String,
        status: String? = null,
        currentStage: String? = null,
        studentNotes: String? = null
    ): GenericSuccessResponse {
        val body = buildJsonObject {
            if (status != null) put("status", status)
            if (currentStage != null) put("currentStage", currentStage)
            if (studentNotes != null) put("studentNotes", studentNotes)
        }.toString()
        return patchJson("/api/student/syllabus/topics/$topicId", body)
    }

    suspend fun replanSyllabus(planId: String, dailyMinutes: Int? = null): ReplanResponse {
        val body = buildJsonObject {
            if (dailyMinutes != null) put("dailyMinutes", dailyMinutes)
        }.toString()
        return postJson("/api/student/syllabus/$planId/replan", body)
    }

    suspend fun deleteSyllabusTopic(topicId: String): GenericSuccessResponse = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/student/syllabus/topics/$topicId")
            .delete()
            .build()
        executeAndDecode(req)
    }

    // ==================== AI TUTOR & VIDEOS ====================

    suspend fun fetchTutorHistory(): TutorHistoryResponse = getDecoded("/api/student/ai-tutor")

    suspend fun askAiTutor(
        question: String,
        mode: String,
        topicId: String? = null,
        subjectHint: String? = null
    ): AskTutorResponse {
        val body = buildJsonObject {
            put("question", question.trim())
            put("mode", mode)
            if (!topicId.isNullOrBlank()) put("topicId", topicId)
            if (!subjectHint.isNullOrBlank()) put("subjectHint", subjectHint)
        }.toString()
        return postJson("/api/student/ai-tutor", body)
    }

    suspend fun fetchStudyVideos(query: String, subject: String = ""): List<StudyVideoResource> {
        val encodedQ = java.net.URLEncoder.encode(query, "UTF-8")
        val encodedS = java.net.URLEncoder.encode(subject, "UTF-8")
        val res: StudyVideosResponse = getDecoded("/api/student/study-videos?query=$encodedQ&subject=$encodedS")
        return res.videos
    }

    // ==================== HOMEWORK / ATTENDANCE / PERFORMANCE / LEADERBOARD / REPORT CARD ====================

    suspend fun fetchHomeworkOverview(): HomeworkOverviewResponse = getDecoded("/api/student/homework")

    suspend fun submitHomeworkAnswers(
        homeworkId: String,
        answers: Map<String, String>,
        images: Map<String, String> = emptyMap()
    ): HomeworkSubmitResult {
        val body = buildJsonObject {
            put("answers", buildJsonObject {
                answers.forEach { (qId, value) -> put(qId, value) }
            })
            if (images.isNotEmpty()) {
                put("images", buildJsonObject {
                    images.forEach { (qId, dataUrl) -> put(qId, dataUrl) }
                })
            }
        }.toString()
        val res: HomeworkSubmitResponse = postJson("/api/student/homework/$homeworkId/submit", body)
        return res.result ?: throw ApiException(res.error ?: "Failed to submit homework.")
    }

    suspend fun fetchProfileState(): StudentProfileStateResponse = getDecoded("/api/student/profile")

    suspend fun updateStudentProfile(name: String, phone: String, email: String): StudentProfileStateResponse {
        val body = buildJsonObject {
            put("name", name.trim())
            put("phone", phone.trim())
            put("email", email.trim())
        }.toString()
        return patchJson("/api/student/profile", body)
    }

    suspend fun changeStudentPin(oldPin: String, newPin: String): GenericSuccessResponse {
        val body = buildJsonObject {
            put("action", "change_pin")
            put("oldPin", oldPin.trim())
            put("newPin", newPin.trim())
        }.toString()
        return patchJson("/api/student/profile", body)
    }

    suspend fun fetchAttendance(): AttendanceResponse = getDecoded("/api/student/attendance")

    suspend fun selfCheckInAttendance(): AttendanceCheckInResponse =
        postJson("/api/student/attendance/check-in", "{}")

    suspend fun fetchStudentAnalytics(): StudentAnalyticsData {
        val res: StudentAnalyticsResponse = getDecoded("/api/analytics/student/me")
        return res.data ?: throw ApiException(res.error ?: "Could not load performance analytics.")
    }

    suspend fun fetchLeaderboard(type: String = "AVERAGE_PERCENTAGE"): LeaderboardData {
        val res: LeaderboardResponse = getDecoded("/api/leaderboards?type=$type")
        return res.data ?: throw ApiException(res.error ?: "Could not load leaderboard.")
    }

    suspend fun fetchReportCard(studentId: String): ReportCardData {
        val res: ReportCardResponse = getDecoded("/api/reports/student/$studentId/card")
        return res.data ?: throw ApiException(res.error ?: "Could not load report card.")
    }

    suspend fun feeOverview(): FeeOverview =
        getDecoded<FeeOverviewResponse>("/api/student/fees").overview

    suspend fun initiateFee(billingMonth: String): FeeCheckout {
        val body = buildJsonObject { put("billingMonth", billingMonth) }.toString()
        return postJson<FeeInitiationResponse>("/api/student/fees/initiate", body).payment
    }

    suspend fun gatewayCheckout(billingMonth: String): String {
        val body = buildJsonObject { put("billingMonth", billingMonth) }.toString()
        return postJson<FeeGatewayResponse>("/api/student/fees/gateway", body).checkoutUrl
    }

    suspend fun reportFee(billingMonth: String, method: String, reference: String) {
        val body = buildJsonObject {
            put("billingMonth", billingMonth)
            put("paymentMethod", method)
            if (method != "Cash" && reference.isNotBlank()) put("utrReference", reference.trim())
        }
        postJson<GenericSuccessResponse>("/api/student/fees/confirm", body.toString())
    }

    suspend fun downloadReceipt(id: String): ByteArray = withContext(Dispatchers.IO) {
        val req = Request.Builder().url("$baseUrl/api/student/fees/receipts/$id").get().build()
        client.newCall(req).execute().use { response ->
            if (!response.isSuccessful) {
                throw ApiException(extractError(response.body?.string().orEmpty()) ?: "Receipt unavailable.", response.code)
            }
            val body = response.body
            if (body == null || body.contentType()?.subtype != "pdf") {
                throw ApiException("The server could not deliver a PDF.")
            }
            body.bytes()
        }
    }

    // ==================== HTTP HELPERS ====================

    private suspend inline fun <reified T> getDecoded(path: String): T = withContext(Dispatchers.IO) {
        val req = Request.Builder().url("$baseUrl$path").get().build()
        executeAndDecode(req)
    }

    private suspend inline fun <reified T> postJson(path: String, jsonBody: String): T = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl$path")
            .post(jsonBody.toRequestBody(jsonMediaType))
            .build()
        executeAndDecode(req)
    }

    private suspend inline fun <reified T> putJson(path: String, jsonBody: String): T = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl$path")
            .put(jsonBody.toRequestBody(jsonMediaType))
            .build()
        executeAndDecode(req)
    }

    private suspend inline fun <reified T> patchJson(path: String, jsonBody: String): T = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl$path")
            .patch(jsonBody.toRequestBody(jsonMediaType))
            .build()
        executeAndDecode(req)
    }

    private inline fun <reified T> executeAndDecode(req: Request): T {
        client.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            if (res.code == 401) {
                throw ApiException("Session expired. Please sign in again.", 401)
            }
            if (!res.isSuccessful) {
                throw ApiException(extractError(raw) ?: "Request failed (${res.code})", res.code)
            }
            val parsed = runCatching { json.decodeFromString<T>(raw) }.getOrElse { err ->
                throw ApiException(
                    if (!res.isSuccessful) "Server error (${res.code})" else "Invalid response format: ${err.message}",
                    res.code
                )
            }
            return parsed
        }
    }

    private fun extractError(raw: String): String? = runCatching {
        val obj = json.decodeFromString<JsonObject>(raw)
        obj["error"]?.toString()?.trim('"')
    }.getOrNull()
}
