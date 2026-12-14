package com.modernlearners.student.ui

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.modernlearners.student.ModernLearnersApp
import com.modernlearners.student.data.model.*
import com.modernlearners.student.data.network.ApiException
import kotlinx.coroutines.launch

enum class MainTab(val id: String, val label: String) {
    HOME("home", "Home"),
    HOMEWORK("homework", "Homework"),
    FEES("fees", "Fees"),
    PRACTICE("practice", "Practice"),
    SYLLABUS("syllabus", "Syllabus"),
    TUTOR("tutor", "AI Tutor"),
    ATTENDANCE("attendance", "Attendance"),
    PERFORMANCE("performance", "Performance"),
    RESULTS("results", "Results"),
    LEADERBOARD("leaderboard", "Leaderboard"),
    REPORT("report", "Report Card")
}

class MainViewModel(application: Application) : AndroidViewModel(application) {
    private val repo = (application as ModernLearnersApp).repository

    var isBootstrapping by mutableStateOf(true)
    var isDark by mutableStateOf(repo.getSavedDarkMode())
    var session by mutableStateOf<StudentSession?>(null)
    var savedRollNumber by mutableStateOf(repo.getSavedRollNumber())

    var activeTab by mutableStateOf(MainTab.HOME)
    var isBusy by mutableStateOf(false)
    var isUploadingPhoto by mutableStateOf(false)
    var isSubmittingExam by mutableStateOf(false)
    var bannerMessage by mutableStateOf<String?>(null)
    var errorMessage by mutableStateOf<String?>(null)

    // Data buckets
    var exams by mutableStateOf<StudentExamsResponse?>(null)
    var homeworkOverview by mutableStateOf<HomeworkOverviewResponse?>(null)
    var homeworkError by mutableStateOf<String?>(null)
    var profileState by mutableStateOf<StudentProfileStateResponse?>(null)
    var showProfileDialog by mutableStateOf(false)
    var syllabusOverview by mutableStateOf<SyllabusOverviewResponse?>(null)
    var completedTopics by mutableStateOf<List<CompletedSyllabusTopicItem>>(emptyList())
    var myPracticePapers by mutableStateOf<List<PracticePaperSummary>>(emptyList())
    var classSharedPapers by mutableStateOf<List<PracticePaperSummary>>(emptyList())
    var tutorHistory by mutableStateOf<TutorHistoryResponse?>(null)
    var studyVideos by mutableStateOf<List<StudyVideoResource>>(emptyList())
    var attendance by mutableStateOf<AttendanceResponse?>(null)
    var analytics by mutableStateOf<StudentAnalyticsData?>(null)
    var results by mutableStateOf<List<StudentResultSummary>>(emptyList())
    var leaderboard by mutableStateOf<LeaderboardData?>(null)
    var leaderboardType by mutableStateOf("AVERAGE_PERCENTAGE")
    var reportCard by mutableStateOf<ReportCardData?>(null)

    // Active full-screen workflows
    var activeExamDelivery by mutableStateOf<AttemptDeliveryData?>(null)
    var activePracticeAttempt by mutableStateOf<PracticeAttemptPayloadResponse?>(null)
    var activeResultDetail by mutableStateOf<ResultDetailData?>(null)
    var activePracticeResult by mutableStateOf<PracticeResultDetailResponse?>(null)

    init {
        viewModelScope.launch {
            runCatching { repo.getSession() }
                .onSuccess { sess ->
                    session = sess
                    if (sess != null) refreshAllData()
                }
            isBootstrapping = false
        }
    }

    fun toggleTheme() {
        isDark = !isDark
        repo.setSavedDarkMode(isDark)
    }

    fun clearAlerts() {
        errorMessage = null
        bannerMessage = null
    }

    fun selectTab(tab: MainTab) {
        activeTab = tab
        loadTabIfNeeded(tab)
    }

    fun login(rollNumber: String, pin: String) {
        viewModelScope.launch {
            isBusy = true
            errorMessage = null
            runCatching { repo.loginStudent(rollNumber, pin) }
                .onSuccess { sess ->
                    session = sess
                    savedRollNumber = sess.rollNumber
                    activeTab = MainTab.HOME
                    refreshAllData()
                }
                .onFailure { err -> errorMessage = err.message ?: "Login failed." }
            isBusy = false
        }
    }

    fun logout() {
        viewModelScope.launch {
            repo.logout()
            session = null
            activeExamDelivery = null
            activePracticeAttempt = null
            activeResultDetail = null
            activePracticeResult = null
            exams = null
            homeworkOverview = null
            results = emptyList()
        }
    }

    fun refreshAllData() {
        val current = session ?: return
        viewModelScope.launch {
            isBusy = true
            runCatching {
                exams = repo.fetchExams()
                syllabusOverview = repo.fetchSyllabusOverview()
            }.onFailure { handleAuthError(it) }
            isBusy = false
        }
        loadTabIfNeeded(activeTab)
        // Prefetch homework, attendance, results & report card quietly
        viewModelScope.launch {
            runCatching { repo.fetchHomeworkOverview() }
                .onSuccess {
                    homeworkOverview = it
                    homeworkError = null
                }
                .onFailure { homeworkError = it.message ?: "Failed to load homework" }
        }
        viewModelScope.launch { runCatching { attendance = repo.fetchAttendance() } }
        viewModelScope.launch { runCatching { results = repo.fetchResults() } }
        viewModelScope.launch { runCatching { reportCard = repo.fetchReportCard(current.studentId) } }
    }

    private fun loadTabIfNeeded(tab: MainTab) {
        val current = session ?: return
        viewModelScope.launch {
            runCatching {
                when (tab) {
                    MainTab.HOME -> {
                        exams = repo.fetchExams()
                        syllabusOverview = repo.fetchSyllabusOverview()
                        runCatching { repo.fetchHomeworkOverview() }
                            .onSuccess {
                                homeworkOverview = it
                                homeworkError = null
                            }
                            .onFailure { homeworkError = it.message ?: "Failed to load homework" }
                        runCatching { repo.fetchAttendance() }.onSuccess { attendance = it }
                    }
                    MainTab.HOMEWORK -> {
                        runCatching { repo.fetchHomeworkOverview() }
                            .onSuccess {
                                homeworkOverview = it
                                homeworkError = null
                            }
                            .onFailure { homeworkError = it.message ?: "Failed to load homework" }
                    }
                    MainTab.FEES -> Unit // The wallet refreshes on foreground and after payment actions.
                    MainTab.PRACTICE -> {
                        completedTopics = repo.fetchCompletedSyllabusTopics()
                        myPracticePapers = repo.fetchMyPracticePapers()
                        classSharedPapers = repo.fetchClassSharedPracticePapers()
                    }
                    MainTab.SYLLABUS -> syllabusOverview = repo.fetchSyllabusOverview()
                    MainTab.TUTOR -> {
                        tutorHistory = repo.fetchTutorHistory()
                        if (studyVideos.isEmpty()) studyVideos = repo.fetchStudyVideos("ICSE science", "")
                    }
                    MainTab.ATTENDANCE -> attendance = repo.fetchAttendance()
                    MainTab.PERFORMANCE -> analytics = repo.fetchStudentAnalytics()
                    MainTab.RESULTS -> results = repo.fetchResults()
                    MainTab.LEADERBOARD -> leaderboard = repo.fetchLeaderboard(leaderboardType)
                    MainTab.REPORT -> reportCard = repo.fetchReportCard(current.studentId)
                }
            }.onFailure { handleAuthError(it) }
        }
    }

    // ==================== EXAMS ====================

    fun startOrResumeExam(examId: String) {
        viewModelScope.launch {
            isBusy = true
            runCatching { repo.startOrResumeExam(examId) }
                .onSuccess { activeExamDelivery = it }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun saveExamAnswer(questionKey: String, selected: List<String>?, text: String?, numeric: Double?) {
        val attId = activeExamDelivery?.attemptId ?: return
        viewModelScope.launch {
            runCatching { repo.saveExamAnswer(attId, questionKey, selected, text, numeric) }
                .onFailure { bannerMessage = "Autosave paused: ${it.message}" }
        }
    }

    fun uploadHandwrittenAnswer(questionId: String, fileName: String, mimeType: String, bytes: ByteArray) {
        val currentDelivery = activeExamDelivery ?: return
        viewModelScope.launch {
            isUploadingPhoto = true
            errorMessage = null
            runCatching {
                repo.uploadHandwrittenAnswer(currentDelivery.attemptId, questionId, fileName, mimeType, bytes)
            }.onSuccess {
                activeExamDelivery = currentDelivery.copy(
                    questions = currentDelivery.questions.map { item ->
                        if (item.resolvedExamQuestionId == questionId) {
                            item.copy(uploadedDocumentCount = item.uploadedDocumentCount + 1)
                        } else item
                    }
                )
                bannerMessage = "Draft photo saved. Linked to question until you submit."
            }.onFailure { err ->
                errorMessage = err.message ?: "Failed to upload draft photo."
            }
            isUploadingPhoto = false
        }
    }

    fun submitCurrentExam() {
        val attId = activeExamDelivery?.attemptId ?: return
        viewModelScope.launch {
            isSubmittingExam = true
            runCatching { repo.submitExamAttempt(attId) }
                .onSuccess { outcome ->
                    activeExamDelivery = null
                    results = repo.fetchResults()
                    exams = repo.fetchExams()
                    bannerMessage = "Submitted! Score ${outcome.percentage}%."
                    if (outcome.resultId.isNotBlank()) openResultDetail(outcome.resultId)
                }
                .onFailure { errorMessage = it.message }
            isSubmittingExam = false
        }
    }

    fun openResultDetail(resultId: String) {
        viewModelScope.launch {
            isBusy = true
            runCatching { repo.fetchResultDetail(resultId) }
                .onSuccess { activeResultDetail = it }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun requestRetake(examId: String, reason: String) {
        viewModelScope.launch {
            runCatching { repo.requestRetake(examId, reason) }
                .onSuccess { bannerMessage = "Retake request sent for teacher review." }
                .onFailure { errorMessage = it.message }
        }
    }

    // ==================== PRACTICE ====================

    fun generatePracticePaper(
        chapterTitle: String,
        subjectName: String?,
        topicId: String?,
        questionCount: Int,
        durationMinutes: Int,
        studentPrompt: String?,
        shareWithClass: Boolean,
        refName: String?,
        refMime: String?,
        refBytes: ByteArray?
    ) {
        viewModelScope.launch {
            isBusy = true
            runCatching {
                repo.generatePracticePaper(
                    chapterTitle, subjectName, topicId, questionCount, durationMinutes,
                    studentPrompt, shareWithClass, refName, refMime, refBytes
                )
            }.onSuccess {
                bannerMessage = "Generated ICSE practice paper: ${it.paper?.title ?: chapterTitle}"
                myPracticePapers = repo.fetchMyPracticePapers()
                completedTopics = repo.fetchCompletedSyllabusTopics()
            }.onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun importPracticeHtml(html: String) {
        viewModelScope.launch {
            isBusy = true
            runCatching { repo.importPracticePaperHtml(html) }
                .onSuccess {
                    myPracticePapers = repo.fetchMyPracticePapers()
                    bannerMessage = "Imported HTML practice paper."
                }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun togglePracticeVisibility(paperId: String, visibility: String) {
        viewModelScope.launch {
            runCatching { repo.togglePracticeVisibility(paperId, visibility) }
                .onSuccess { myPracticePapers = repo.fetchMyPracticePapers() }
                .onFailure { errorMessage = it.message }
        }
    }

    fun startPracticePaper(paper: PracticePaperSummary) {
        viewModelScope.launch {
            isBusy = true
            runCatching {
                val attId = repo.startPracticeAttempt(paper.id)
                repo.fetchPracticeAttempt(attId)
            }.onSuccess { activePracticeAttempt = it }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun savePracticeAnswer(questionIndex: Int, selected: List<String>?, text: String?, numeric: Double?) {
        val attId = activePracticeAttempt?.attempt?.id ?: return
        viewModelScope.launch {
            runCatching { repo.savePracticeAnswer(attId, questionIndex, selected, text, numeric) }
        }
    }

    fun submitPracticeAttempt() {
        val attId = activePracticeAttempt?.attempt?.id ?: return
        viewModelScope.launch {
            isBusy = true
            runCatching { repo.submitPracticeAttempt(attId) }
                .onSuccess { sub ->
                    activePracticeAttempt = null
                    myPracticePapers = repo.fetchMyPracticePapers()
                    if (sub.resultId.isNotBlank()) openPracticeResult(sub.resultId)
                }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun openPracticeResult(resultId: String) {
        viewModelScope.launch {
            runCatching { repo.fetchPracticeResult(resultId) }
                .onSuccess { activePracticeResult = it }
                .onFailure { errorMessage = it.message }
        }
    }

    // ==================== SYLLABUS / TUTOR / ATTENDANCE / LEADERBOARD ====================

    fun createSyllabusPlan(title: String, subject: String, rawTopicsText: String, dailyMins: Int) {
        viewModelScope.launch {
            isBusy = true
            runCatching { repo.createSyllabusPlan(title, subject, rawTopicsText, dailyMins) }
                .onSuccess { syllabusOverview = repo.fetchSyllabusOverview() }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun updateSyllabusTopic(topicId: String, status: String?, stage: String?) {
        viewModelScope.launch {
            isBusy = true
            runCatching { repo.updateSyllabusTopic(topicId, status, stage) }
                .onSuccess {
                    syllabusOverview = repo.fetchSyllabusOverview()
                    if (status == "COMPLETED") completedTopics = repo.fetchCompletedSyllabusTopics()
                }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun replanSyllabus(planId: String) {
        viewModelScope.launch {
            isBusy = true
            runCatching { repo.replanSyllabus(planId) }
                .onSuccess {
                    syllabusOverview = repo.fetchSyllabusOverview()
                    bannerMessage = "Schedule recalculated!"
                }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun askAiTutor(question: String, mode: String, topicId: String?, subjectHint: String?) {
        viewModelScope.launch {
            isBusy = true
            runCatching { repo.askAiTutor(question, mode, topicId, subjectHint) }
                .onSuccess { tutorHistory = repo.fetchTutorHistory() }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun searchVideos(query: String, subject: String) {
        viewModelScope.launch {
            runCatching { repo.fetchStudyVideos(query, subject) }
                .onSuccess { studyVideos = it }
        }
    }

    fun refreshHomework() {
        viewModelScope.launch {
            isBusy = true
            homeworkError = null
            runCatching { repo.fetchHomeworkOverview() }
                .onSuccess {
                    homeworkOverview = it
                    homeworkError = null
                }
                .onFailure {
                    homeworkError = it.message ?: "Failed to load homework"
                    errorMessage = it.message
                }
            isBusy = false
        }
    }

    fun submitHomework(
        homeworkId: String,
        answers: Map<String, String>,
        images: Map<String, String> = emptyMap()
    ) {
        viewModelScope.launch {
            isBusy = true
            errorMessage = null
            runCatching { repo.submitHomeworkAnswers(homeworkId, answers, images) }
                .onSuccess { res ->
                    homeworkOverview = runCatching { repo.fetchHomeworkOverview() }.getOrNull() ?: homeworkOverview
                    val scoreLabel = if (res.score % 1.0 == 0.0) "${res.score.toInt()}" else "${res.score}"
                    bannerMessage = "AI Graded: $scoreLabel/${res.maxMarks} (${res.percentage.toInt()}%)!"
                }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun deleteSyllabusTopic(topicId: String) {
        viewModelScope.launch {
            isBusy = true
            runCatching { repo.deleteSyllabusTopic(topicId) }
                .onSuccess {
                    syllabusOverview = repo.fetchSyllabusOverview()
                    bannerMessage = "Topic removed from syllabus"
                }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun openProfileDialog() {
        showProfileDialog = true
        viewModelScope.launch {
            runCatching { repo.fetchProfileState() }
                .onSuccess { profileState = it }
        }
    }

    fun updateProfile(name: String, phone: String, email: String) {
        viewModelScope.launch {
            isBusy = true
            errorMessage = null
            runCatching { repo.updateStudentProfile(name, phone, email) }
                .onSuccess { res ->
                    profileState = res
                    res.student?.let { st ->
                        session = session?.copy(name = st.name)
                    }
                    bannerMessage = res.message ?: "Profile updated"
                }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun changePin(oldPin: String, newPin: String) {
        viewModelScope.launch {
            isBusy = true
            errorMessage = null
            runCatching { repo.changeStudentPin(oldPin, newPin) }
                .onSuccess { res ->
                    bannerMessage = res.message ?: "4-digit PIN updated!"
                    showProfileDialog = false
                }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun selfCheckInAttendance() {
        viewModelScope.launch {
            isBusy = true
            errorMessage = null
            runCatching { repo.selfCheckInAttendance() }
                .onSuccess { res ->
                    attendance = runCatching { repo.fetchAttendance() }.getOrNull() ?: attendance
                    bannerMessage = res.message?.takeIf { it.isNotBlank() } ?: "Attendance checked in!"
                }
                .onFailure { errorMessage = it.message }
            isBusy = false
        }
    }

    fun changeLeaderboardType(type: String) {
        leaderboardType = type
        viewModelScope.launch {
            runCatching { repo.fetchLeaderboard(type) }
                .onSuccess { leaderboard = it }
                .onFailure { errorMessage = it.message }
        }
    }

    private fun handleAuthError(err: Throwable) {
        if (err is ApiException && err.code == 401) {
            logout()
        } else {
            errorMessage = err.message
        }
    }
}
