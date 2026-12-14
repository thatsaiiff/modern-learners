package com.modernlearners.student.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
data class PublicKeyResponse(
    val success: Boolean = false,
    val publicKey: String = "",
    val algorithm: String = "RSA-OAEP-256",
    val error: String? = null
)

@Serializable
data class StudentSession(
    val studentId: String = "",
    val studentCode: String = "",
    val rollNumber: String = "",
    val classId: String? = null,
    val classNumber: Int = 8,
    val name: String = "",
    val role: String = "STUDENT",
    val activeSessionId: String? = null,
    val activeSessionName: String? = null
)

@Serializable
data class StudentLoginResponse(
    val success: Boolean = false,
    val message: String? = null,
    val student: StudentSession? = null,
    val error: String? = null
)

@Serializable
data class MeResponse(
    val success: Boolean = false,
    val session: StudentSession? = null,
    val error: String? = null
)

// ==================== EXAMS ====================

@Serializable
data class LatestAttemptMeta(
    val id: String = "",
    val attemptNumber: Int = 1,
    val status: String = "",
    val startedAt: String? = null,
    val submittedAt: String? = null,
    val autoSubmitted: Boolean = false
)

@Serializable
data class ExamCardItem(
    val id: String = "",
    val examId: String = "",
    val assignmentId: String = "",
    val examCode: String? = null,
    val title: String = "",
    val description: String? = null,
    val subjectName: String? = null,
    val subjectCode: String? = null,
    val subject: SimpleNameObj? = null,
    val className: String? = null,
    @SerialName("class") val classObj: SimpleNameObj? = null,
    val chapterName: String? = null,
    val durationMinutes: Int = 30,
    val totalQuestions: Int = 0,
    val totalMarks: Double = 0.0,
    val passingPercentage: Double = 33.0,
    val startAt: String? = null,
    val loginDeadline: String? = null,
    val startTime: String? = null,
    val endTime: String? = null,
    val allowedAttempts: Int = 1,
    val attemptsCount: Int = 0,
    val status: String = "",
    val isEligible: Boolean = true,
    val ineligibilityReason: String? = null,
    val remainingAttempts: Int? = null,
    val activeAttemptId: String? = null,
    val inProgressAttemptId: String? = null,
    val latestAttempt: LatestAttemptMeta? = null,
    val lastResultId: String? = null,
    val lastResultScore: Double? = null,
    val lastResultPercentage: Double? = null
) {
    val resolvedExamId: String get() = examId.ifBlank { id }
    val uniqueKey: String get() = assignmentId.ifBlank { resolvedExamId }
    val resolvedActiveAttemptId: String? get() = activeAttemptId ?: inProgressAttemptId
    val resolvedSubject: String get() = subjectName ?: subject?.name ?: "General"
    val resolvedClass: String get() = className ?: classObj?.name ?: ""
}

@Serializable
data class SimpleNameObj(
    val id: String? = null,
    val name: String = "",
    val code: String? = null
)

@Serializable
data class StudentExamsResponse(
    val success: Boolean = false,
    val available: List<ExamCardItem> = emptyList(),
    val upcoming: List<ExamCardItem> = emptyList(),
    val completed: List<ExamCardItem> = emptyList(),
    val expired: List<ExamCardItem> = emptyList(),
    val error: String? = null
)

@Serializable
data class AttemptOption(
    val id: String = "",
    val text: String = ""
)

@Serializable
data class AttemptQuestionImage(
    val src: String = "",
    val alt: String? = null
)

@Serializable
data class AttemptQuestionBody(
    val text: String = "",
    val image: AttemptQuestionImage? = null
)

@Serializable
data class SavedAttemptAnswer(
    val selectedOptions: List<String>? = null,
    val answerText: String? = null,
    val numericAnswer: Double? = null
)

@Serializable
data class AttemptQuestionItem(
    val id: String = "",
    val examQuestionId: String? = null,
    val questionKey: String = "",
    val displayOrder: Int = 1,
    val customId: String? = null,
    val type: String = "mcq",
    val topic: String? = null,
    val difficulty: String? = null,
    val marks: Double = 1.0,
    val question: AttemptQuestionBody = AttemptQuestionBody(),
    val options: List<AttemptOption> = emptyList(),
    val currentAnswer: SavedAttemptAnswer? = null,
    val uploadedDocumentCount: Int = 0
) {
    val resolvedExamQuestionId: String get() = examQuestionId ?: id
}

@Serializable
data class AttemptDeliveryData(
    val attemptId: String = "",
    val examId: String = "",
    val examTitle: String = "",
    val className: String = "",
    val subjectName: String = "",
    val instructions: String? = null,
    val attemptNumber: Int = 1,
    val status: String = "IN_PROGRESS",
    val startedAt: String? = null,
    val serverDeadline: String? = null,
    val durationMinutes: Int = 30,
    val remainingSeconds: Long = 0L,
    val totalQuestions: Int = 0,
    val questions: List<AttemptQuestionItem> = emptyList()
)

@Serializable
data class AttemptDeliveryResponse(
    val success: Boolean = false,
    val message: String? = null,
    val data: AttemptDeliveryData? = null,
    val error: String? = null
)

@Serializable
data class SubmitExamOutcome(
    val resultId: String = "",
    val score: Double? = null,
    val rawMarks: Double? = null,
    val maximumMarks: Double? = null,
    val percentage: Double = 0.0,
    val grade: String = "",
    val performanceLabel: String = "",
    val passed: Boolean = false,
    val autoSubmitted: Boolean = false,
    val pendingSubjectiveReview: Boolean = false
)

@Serializable
data class SubmitExamResponse(
    val success: Boolean = false,
    val message: String? = null,
    val data: SubmitExamOutcome? = null,
    val error: String? = null
)

@Serializable
data class GenericSuccessResponse(
    val success: Boolean = false,
    val message: String? = null,
    val error: String? = null
)

// ==================== RESULTS ====================

@Serializable
data class StudentResultSummary(
    val id: String = "",
    val examId: String = "",
    val examTitle: String = "",
    val subjectName: String = "",
    val className: String = "",
    val chapterName: String? = null,
    val rawMarks: Double = 0.0,
    val maximumMarks: Double = 0.0,
    val percentage: Double = 0.0,
    val grade: String = "",
    val performanceLabel: String = "",
    val passed: Boolean = false,
    val attemptNumber: Int = 1,
    val isOfficial: Boolean = true,
    val status: String = "",
    val aiDraftRawMarks: Double? = null,
    val aiDraftPercentage: Double? = null,
    val aiCheckedCount: Int? = null,
    val pendingReviewCount: Int? = null,
    val submittedAt: String? = null
)

@Serializable
data class StudentResultsResponse(
    val success: Boolean = false,
    val results: List<StudentResultSummary> = emptyList(),
    val error: String? = null
)

@Serializable
data class MarkingCriterion(
    val id: String = "",
    val title: String = "",
    val maxMarks: Double = 0.0
)

@Serializable
data class TopicAccuracyStat(
    val topic: String = "",
    val total: Int = 0,
    val correct: Int = 0,
    val accuracy: Double = 0.0
)

@Serializable
data class ResultQuestionDetail(
    val index: Int = 1,
    val examQuestionId: String? = null,
    val customId: String? = null,
    val type: String? = null,
    val topic: String? = null,
    val difficulty: String? = null,
    val maxMarks: Double = 1.0,
    val marksAwarded: Double = 0.0,
    val isCorrect: Boolean = false,
    val questionText: String = "",
    val options: List<AttemptOption>? = null,
    val selectedAnswer: JsonElement? = null,
    val correctAnswer: JsonElement? = null,
    val explanation: String? = null,
    val isSubjective: Boolean = false,
    val subjectiveStatus: String? = null,
    val aiProposedMarks: Double? = null,
    val aiFeedback: String? = null,
    val aiImprovementSuggestions: List<String> = emptyList(),
    val teacherFeedback: String? = null,
    val reviewAction: String? = null,
    val markingCriteria: List<MarkingCriterion>? = null
)

@Serializable
data class ResultDetailHeader(
    val id: String = "",
    val attemptId: String = "",
    val attemptNumber: Int = 1,
    val rawMarks: Double = 0.0,
    val maximumMarks: Double = 0.0,
    val percentage: Double = 0.0,
    val grade: String = "",
    val performanceLabel: String = "",
    val passed: Boolean = false,
    val correctCount: Int = 0,
    val wrongCount: Int = 0,
    val unansweredCount: Int = 0,
    val isOfficial: Boolean = true,
    val status: String = "",
    val submittedAt: String? = null,
    val durationSeconds: Int = 0,
    val aiDraftRawMarks: Double? = null,
    val aiDraftPercentage: Double? = null,
    val aiCheckedCount: Int = 0,
    val pendingReviewCount: Int = 0
)

@Serializable
data class ResultExamMeta(
    val id: String = "",
    val title: String = "",
    val subjectName: String = "",
    val className: String = "",
    val chapterName: String? = null,
    val passingPercentage: Double = 33.0,
    val multiAttemptRule: String = ""
)

@Serializable
data class ResultAnalysisBlock(
    val topicStats: List<TopicAccuracyStat> = emptyList(),
    val weakTopics: List<TopicAccuracyStat> = emptyList()
)

@Serializable
data class ResultDetailData(
    val result: ResultDetailHeader = ResultDetailHeader(),
    val student: SimpleNameObj? = null,
    val exam: ResultExamMeta = ResultExamMeta(),
    val analysis: ResultAnalysisBlock = ResultAnalysisBlock(),
    val questions: List<ResultQuestionDetail> = emptyList()
)

@Serializable
data class ResultDetailResponse(
    val success: Boolean = false,
    val data: ResultDetailData? = null,
    val error: String? = null
)

// ==================== PRACTICE ====================

@Serializable
data class CompletedSyllabusTopicItem(
    val id: String = "",
    val planId: String = "",
    val planTitle: String = "",
    val subjectName: String = "",
    val unitName: String? = null,
    val title: String = "",
    val completedAt: String? = null,
    val completionRecency: String = "MARKED_COMPLETED",
    val completedLabel: String = "Marked completed",
    val hasGeneratedPaper: Boolean = false
)

@Serializable
data class PracticeSyllabusTopicsResponse(
    val success: Boolean = false,
    val topics: List<CompletedSyllabusTopicItem> = emptyList(),
    val error: String? = null
)

@Serializable
data class PracticePaperSummary(
    val id: String = "",
    val practiceCode: String = "",
    val title: String = "",
    val description: String? = null,
    val instructions: String? = null,
    val chapter: String? = null,
    val topic: String? = null,
    val totalQuestions: Int = 0,
    val totalMarks: Double = 0.0,
    val durationMinutes: Int = 25,
    val sourceType: String = "",
    val visibility: String = "PRIVATE",
    val status: String = "ACTIVE",
    val className: String? = null,
    val subjectName: String? = null,
    val createdAt: String? = null,
    val attemptsCount: Int = 0,
    val resultsCount: Int = 0,
    val lastAttemptStatus: String? = null,
    val lastResultId: String? = null
)

@Serializable
data class PracticePapersResponse(
    val success: Boolean = false,
    val papers: List<PracticePaperSummary> = emptyList(),
    val error: String? = null
)

@Serializable
data class GeneratePracticePaperResponse(
    val success: Boolean = false,
    val paper: PracticePaperSummary? = null,
    val model: String? = null,
    val error: String? = null
)

@Serializable
data class PracticeAttemptStartWrapper(
    val id: String = "",
    val status: String = "IN_PROGRESS",
    val attemptNumber: Int = 1,
    val serverDeadline: String? = null,
    val remainingMs: Long = 0L
)

@Serializable
data class StartPracticeAttemptResponse(
    val success: Boolean = false,
    val attempt: PracticeAttemptStartWrapper? = null,
    val error: String? = null
)

@Serializable
data class DeliveredPracticeQuestion(
    val questionIndex: Int = 1,
    val type: String = "mcq",
    val topic: String? = null,
    val difficulty: String? = null,
    val marks: Double = 1.0,
    val question: AttemptQuestionBody = AttemptQuestionBody(),
    val options: List<AttemptOption> = emptyList()
)

@Serializable
data class PracticeAttemptPayloadResponse(
    val success: Boolean = false,
    val attempt: PracticeAttemptStartWrapper? = null,
    val paper: PracticePaperSummary? = null,
    val questions: List<DeliveredPracticeQuestion> = emptyList(),
    val answers: Map<String, SavedAttemptAnswer> = emptyMap(),
    val resultId: String? = null,
    val error: String? = null
)

@Serializable
data class PracticeResultSummary(
    val id: String = "",
    val attemptId: String = "",
    val rawMarks: Double = 0.0,
    val maximumMarks: Double = 0.0,
    val percentage: Double = 0.0,
    val grade: String = "",
    val performanceLabel: String = "",
    val passed: Boolean = false,
    val correctCount: Int = 0,
    val wrongCount: Int = 0,
    val unansweredCount: Int = 0,
    val aiTutorFeedback: String? = null,
    val isOfficial: Boolean = false,
    val createdAt: String? = null
)

@Serializable
data class PracticeSubmitResponse(
    val success: Boolean = false,
    val resultId: String = "",
    val alreadySubmitted: Boolean = false,
    val result: PracticeResultSummary? = null,
    val error: String? = null
)

@Serializable
data class PracticeResultQuestionItem(
    val questionIndex: Int = 1,
    val type: String = "mcq",
    val questionText: String = "",
    val options: List<AttemptOption> = emptyList(),
    val marks: Double = 1.0,
    val marksAwarded: Double = 0.0,
    val isCorrect: Boolean? = null,
    val studentAnswer: SavedAttemptAnswer? = null
)

@Serializable
data class PracticeResultDetailResponse(
    val success: Boolean = false,
    val result: PracticeResultSummary? = null,
    val paper: PracticePaperSummary? = null,
    val questions: List<PracticeResultQuestionItem> = emptyList(),
    val error: String? = null
)

// ==================== SYLLABUS ====================

@Serializable
data class SyllabusTopicItem(
    val id: String = "",
    val planId: String = "",
    val unitName: String? = null,
    val title: String = "",
    val estimatedMinutes: Int = 45,
    val status: String = "NOT_STARTED",
    val currentStage: String = "UNDERSTAND",
    val assignedDate: String? = null,
    val assignedTimeSlot: String? = null,
    val studentNotes: String? = null,
    val completedAt: String? = null
)

@Serializable
data class SyllabusPlanItem(
    val id: String = "",
    val title: String = "",
    val subjectName: String = "",
    val dailyMinutes: Int = 60,
    val examTargetDate: String? = null,
    val topics: List<SyllabusTopicItem> = emptyList()
)

@Serializable
data class NextScheduledTopic(
    val id: String = "",
    val title: String = "",
    val subjectName: String = "",
    val assignedDate: String? = null,
    val assignedTimeSlot: String? = null,
    val currentStage: String = "UNDERSTAND"
)

@Serializable
data class SyllabusStats(
    val totalTopics: Int = 0,
    val completedCount: Int = 0,
    val leftCount: Int = 0,
    val completionRate: Double = 0.0,
    val highlyDoubtfulCount: Int = 0,
    val needsImprovementCount: Int = 0,
    val notUnderstoodCount: Int = 0,
    val inProgressCount: Int = 0,
    val nextScheduledTopic: NextScheduledTopic? = null
)

@Serializable
data class SyllabusOverviewResponse(
    val success: Boolean = false,
    val plans: List<SyllabusPlanItem> = emptyList(),
    val stats: SyllabusStats? = null,
    val error: String? = null
)

@Serializable
data class ReplanResponse(
    val success: Boolean = false,
    val plan: SyllabusPlanItem? = null,
    val error: String? = null
)

// ==================== AI TUTOR & VIDEOS ====================

@Serializable
data class StudyVideoResource(
    val title: String = "",
    val channel: String? = null,
    val channelTitle: String? = null,
    val searchQuery: String? = null,
    val url: String = "",
    val durationLabel: String? = null,
    val videoId: String? = null
) {
    val resolvedChannel: String get() = channelTitle ?: channel ?: "YouTube Lesson"
}

@Serializable
data class TutorMessageItem(
    val id: String = "",
    val role: String = "user",
    val mode: String = "SOCRATIC",
    val content: String = "",
    val topicId: String? = null,
    val youtubeQueries: List<StudyVideoResource>? = null,
    val createdAt: String? = null
)

@Serializable
data class TutorQuota(
    val usedToday: Int = 0,
    val limit: Int = 25,
    val remaining: Int = 25
)

@Serializable
data class DoubtTopicRef(
    val id: String = "",
    val title: String = "",
    val status: String = "",
    val subjectName: String = ""
)

@Serializable
data class TutorHistoryResponse(
    val success: Boolean = false,
    val messages: List<TutorMessageItem> = emptyList(),
    val quota: TutorQuota = TutorQuota(),
    val doubtTopics: List<DoubtTopicRef> = emptyList(),
    val omnirouteConfigured: Boolean = true,
    val error: String? = null
)

@Serializable
data class AskTutorResponse(
    val success: Boolean = false,
    val message: TutorMessageItem? = null,
    val quota: TutorQuota? = null,
    val error: String? = null
)

@Serializable
data class StudyVideosResponse(
    val success: Boolean = false,
    val videos: List<StudyVideoResource> = emptyList(),
    val error: String? = null
)

// ==================== ATTENDANCE ====================

@Serializable
data class AttendanceStudentInfo(
    val id: String = "",
    val name: String = "",
    val studentCode: String = "",
    val rollNumber: String = "",
    val className: String = ""
)

@Serializable
data class AttendanceSummaryStats(
    val attendancePercentage: Double = 100.0,
    val totalSessions: Int = 0,
    val presentCount: Int = 0,
    val lateCount: Int = 0,
    val absentCount: Int = 0,
    val isLowAttendance: Boolean = false
)

@Serializable
data class ActiveCheckInSession(
    val id: String = "",
    val title: String = "",
    val endTime: String = ""
)

@Serializable
data class AttendanceRecordItem(
    val id: String = "",
    val sessionId: String = "",
    val sessionTitle: String = "",
    val className: String = "",
    val date: String = "",
    val status: String = "",
    val method: String? = null
)

@Serializable
data class AttendanceTodayRecord(
    val id: String = "",
    val sessionId: String = "",
    val sessionTitle: String? = null,
    val status: String = "",
    val method: String? = null,
    val markedAt: String? = null,
    val remarks: String? = null
)

@Serializable
data class AttendanceDataPayload(
    val studentInfo: AttendanceStudentInfo? = null,
    val summary: AttendanceSummaryStats? = null,
    val activeCheckInSession: ActiveCheckInSession? = null,
    val selfCheckInAvailable: Boolean = true,
    val todayKey: String = "",
    val todayRecord: AttendanceTodayRecord? = null,
    val recentRecords: List<AttendanceRecordItem> = emptyList()
)

@Serializable
data class AttendanceResponse(
    val success: Boolean = false,
    val data: AttendanceDataPayload? = null,
    val studentInfo: AttendanceStudentInfo? = null,
    val summary: AttendanceSummaryStats? = null,
    val activeCheckInSession: ActiveCheckInSession? = null,
    val selfCheckInAvailable: Boolean = true,
    val todayKey: String = "",
    val todayRecord: AttendanceTodayRecord? = null,
    val recentRecords: List<AttendanceRecordItem> = emptyList(),
    val error: String? = null
) {
    val resolvedData: AttendanceDataPayload
        get() = data ?: AttendanceDataPayload(
            studentInfo = studentInfo,
            summary = summary,
            activeCheckInSession = activeCheckInSession,
            selfCheckInAvailable = selfCheckInAvailable,
            todayKey = todayKey,
            todayRecord = todayRecord,
            recentRecords = recentRecords
        )
}

@Serializable
data class AttendanceCheckInResponse(
    val success: Boolean = false,
    val alreadyMarked: Boolean = false,
    val lockedByAdmin: Boolean = false,
    val message: String? = null,
    val error: String? = null
)

// ==================== ANALYTICS / PERFORMANCE ====================

@Serializable
data class PerformanceSummaryMetrics(
    val overallAverage: Double? = null,
    val passRate: Double? = null,
    val testsAttempted: Int = 0,
    val testsPassed: Int = 0,
    val testsFailed: Int = 0,
    val highestScore: Double? = null,
    val lowestScore: Double? = null,
    val currentGrade: String = "N/A",
    val grade: String? = null,
    val trendDirection: String = "STABLE"
) {
    val resolvedGrade: String get() = grade ?: currentGrade
}

@Serializable
data class PerformanceTrendPoint(
    val examTitle: String = "",
    val subjectName: String = "",
    val percentage: Double = 0.0,
    val date: String? = null
)

@Serializable
data class SubjectPerformanceItem(
    val code: String = "",
    val name: String = "",
    val testCount: Int = 0,
    val average: Double = 0.0,
    val passRate: Double = 0.0,
    val highest: Double = 0.0,
    val lowest: Double = 0.0
)

@Serializable
data class TopicPerformanceItem(
    val topic: String = "",
    val subjectName: String = "",
    val totalQuestions: Int = 0,
    val correct: Int = 0,
    val incorrect: Int = 0,
    val accuracy: Double = 0.0,
    val status: String = ""
)

@Serializable
data class DifficultyPerformanceItem(
    val difficulty: String = "",
    val totalQuestions: Int = 0,
    val correct: Int = 0,
    val accuracy: Double? = null
)

@Serializable
data class NeedsAttentionTrigger(
    val code: String = "",
    val title: String = "",
    val detail: String = "",
    val severity: String = "MEDIUM"
)

@Serializable
data class StudentAnalyticsData(
    val summary: PerformanceSummaryMetrics = PerformanceSummaryMetrics(),
    val performanceTrend: List<PerformanceTrendPoint> = emptyList(),
    val subjectPerformance: List<SubjectPerformanceItem> = emptyList(),
    val topicPerformance: List<TopicPerformanceItem> = emptyList(),
    val difficultyPerformance: List<DifficultyPerformanceItem> = emptyList(),
    val weakTopics: List<TopicPerformanceItem> = emptyList(),
    val needsAttentionAlerts: List<NeedsAttentionTrigger> = emptyList()
)

@Serializable
data class StudentAnalyticsResponse(
    val success: Boolean = false,
    val data: StudentAnalyticsData? = null,
    val error: String? = null
)

// ==================== LEADERBOARD ====================

@Serializable
data class LeaderboardEntry(
    val rank: Int = 1,
    val studentId: String = "",
    val studentCode: String = "",
    val name: String = "",
    val rollNumber: String = "",
    val className: String = "",
    val classNumber: Int = 8,
    val eligibleTestsCount: Int = 0,
    val passRate: Double? = null,
    val totalMarks: Double = 0.0,
    val averagePercentage: Double? = null,
    val primaryValue: Double = 0.0,
    val isSelf: Boolean = false
)

@Serializable
data class LeaderboardData(
    val enabled: Boolean = true,
    val type: String = "AVERAGE_PERCENTAGE",
    val totalParticipants: Int = 0,
    val entries: List<LeaderboardEntry> = emptyList(),
    val myPosition: LeaderboardEntry? = null
)

@Serializable
data class LeaderboardResponse(
    val success: Boolean = false,
    val data: LeaderboardData? = null,
    val error: String? = null
)

// ==================== REPORT CARD ====================

@Serializable
data class ReportAcademyInfo(
    val name: String = "Mindora",
    val brandSubtitle: String = "Maintained by Saif",
    val reportTitle: String = "Academic Report Card",
    val generatedAt: String = ""
)

@Serializable
data class ReportStudentInfo(
    val id: String = "",
    val name: String = "",
    val studentCode: String = "",
    val rollNumber: String = "",
    val className: String = "",
    val classNumber: Int = 8,
    val sessionName: String = "",
    val status: String = "ACTIVE"
)

@Serializable
data class ReportSubjectRow(
    val code: String = "",
    val name: String = "",
    val testsCount: Int = 0,
    val averagePercentage: Double = 0.0,
    val passRate: Double = 0.0,
    val highestScore: Double = 0.0,
    val lowestScore: Double = 0.0,
    val grade: String = ""
)

@Serializable
data class ReportRecentExamRow(
    val date: String = "",
    val title: String = "",
    val subjectName: String = "",
    val score: Double = 0.0,
    val maxMarks: Double = 0.0,
    val percentage: Double = 0.0,
    val grade: String = "",
    val passed: Boolean = false
)

@Serializable
data class TeacherRemarkInfo(
    val remark: String = "",
    val authorName: String? = null,
    val updatedAt: String? = null
)

@Serializable
data class ReportCardData(
    val academy: ReportAcademyInfo = ReportAcademyInfo(),
    val student: ReportStudentInfo = ReportStudentInfo(),
    val performanceSummary: PerformanceSummaryMetrics = PerformanceSummaryMetrics(),
    val attendanceSummary: AttendanceSummaryStats = AttendanceSummaryStats(),
    val subjectBreakdown: List<ReportSubjectRow> = emptyList(),
    val recentExams: List<ReportRecentExamRow> = emptyList(),
    val strengths: List<String> = emptyList(),
    val areasForImprovement: List<String> = emptyList(),
    val teacherRemark: TeacherRemarkInfo? = null
)

@Serializable
data class ReportCardResponse(
    val success: Boolean = false,
    val data: ReportCardData? = null,
    val error: String? = null
)

// ==================== HOMEWORK (48H TASKS & DAILY MATHS) ====================

@Serializable
data class HomeworkOptionItem(
    val id: String = "",
    val text: String = "",
    val correct: Boolean? = null
)

@Serializable
data class HomeworkQuestionItem(
    val id: String = "",
    val type: String = "MCQ",
    val text: String = "",
    val marks: Int = 1,
    val options: List<HomeworkOptionItem> = emptyList(),
    val explanation: String? = null
)

@Serializable
data class HomeworkQuestionEvalItem(
    val questionId: String = "",
    val score: Double = 0.0,
    val maxMarks: Int = 1,
    val feedback: String = ""
)

@Serializable
data class HomeworkAiFeedbackPayload(
    val overallFeedback: String = "",
    val perQuestion: Map<String, HomeworkQuestionEvalItem> = emptyMap()
)

@Serializable
data class HomeworkAssignmentItem(
    val id: String = "",
    val title: String = "",
    val subjectName: String = "",
    val topicTitle: String? = null,
    val triggerType: String = "",
    val assignedDayKey: String = "",
    val status: String = "PENDING",
    val totalQuestions: Int = 0,
    val maxMarks: Int = 0,
    val score: Double? = null,
    val percentage: Double? = null,
    val assignedAt: String = "",
    val dueAt: String = "",
    val completedAt: String? = null,
    val answers: Map<String, String>? = null,
    val aiFeedback: HomeworkAiFeedbackPayload? = null,
    val aiTutorRecommended: Boolean = false,
    val questions: List<HomeworkQuestionItem> = emptyList()
)

@Serializable
data class StudentHomeworkMetrics(
    val totalAssigned: Int = 0,
    val completedCount: Int = 0,
    val pendingCount: Int = 0,
    val expiredCount: Int = 0,
    val completionRate: Double = 0.0,
    val averageScorePercentage: Double = 0.0,
    val isMathsOnly: Boolean = false
)

@Serializable
data class HomeworkOverviewResponse(
    val success: Boolean = false,
    val metrics: StudentHomeworkMetrics = StudentHomeworkMetrics(),
    val assignments: List<HomeworkAssignmentItem> = emptyList(),
    val error: String? = null
)

@Serializable
data class HomeworkSubmitResult(
    val id: String = "",
    val status: String = "COMPLETED",
    val score: Double = 0.0,
    val maxMarks: Int = 0,
    val percentage: Double = 0.0,
    val completedAt: String? = null,
    val aiFeedback: HomeworkAiFeedbackPayload? = null,
    val questions: List<HomeworkQuestionItem> = emptyList()
)

@Serializable
data class HomeworkSubmitResponse(
    val success: Boolean = false,
    val result: HomeworkSubmitResult? = null,
    val error: String? = null
)

// ==================== PROFILE & PIN MANAGEMENT ====================

@Serializable
data class StudentProfileDto(
    val id: String = "",
    val studentCode: String = "",
    val name: String = "",
    val email: String? = null,
    val phone: String? = null,
    val className: String = "",
    val rollNumber: String = ""
)

@Serializable
data class StudentProfileStateResponse(
    val success: Boolean = false,
    val student: StudentProfileDto? = null,
    val autoApprove: Boolean = true,
    val status: String? = null,
    val message: String? = null,
    val error: String? = null
)
