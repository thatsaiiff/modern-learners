package com.modernlearners.student

import com.modernlearners.student.data.model.*
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ApiModelsSerializationTest {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    @Test
    fun resultDetail_decodesProvisionalAiDraftFieldsAndRubric() {
        val raw = """
            {
              "success": true,
              "data": {
                "result": {
                  "id": "res-1",
                  "attemptId": "att-1",
                  "attemptNumber": 1,
                  "rawMarks": 10.0,
                  "maximumMarks": 30.0,
                  "percentage": 33.3,
                  "grade": "C",
                  "performanceLabel": "Satisfactory",
                  "passed": true,
                  "correctCount": 10,
                  "wrongCount": 1,
                  "unansweredCount": 0,
                  "isOfficial": true,
                  "status": "PUBLISHED",
                  "durationSeconds": 640,
                  "aiDraftRawMarks": 24.0,
                  "aiDraftPercentage": 80.0,
                  "aiCheckedCount": 12,
                  "pendingReviewCount": 12
                },
                "exam": {
                  "id": "ex-1",
                  "title": "The Endocrine System",
                  "subjectName": "Biology",
                  "className": "Class 8",
                  "chapterName": "Endocrine System",
                  "passingPercentage": 33.0,
                  "multiAttemptRule": "BEST"
                },
                "questions": [
                  {
                    "index": 11,
                    "customId": "BIO8-END-011",
                    "type": "short_answer",
                    "maxMarks": 2.0,
                    "marksAwarded": 0.0,
                    "isCorrect": false,
                    "questionText": "Define hormone.",
                    "isSubjective": true,
                    "subjectiveStatus": "AI_EVALUATED",
                    "aiProposedMarks": 2.0,
                    "aiFeedback": "Clear and accurate definition.",
                    "markingCriteria": [
                      { "id": "c1", "title": "Chemical messenger", "maxMarks": 1.0 },
                      { "id": "c2", "title": "Target organ transport", "maxMarks": 1.0 }
                    ]
                  }
                ]
              }
            }
        """.trimIndent()

        val parsed = json.decodeFromString<ResultDetailResponse>(raw)
        assertTrue(parsed.success)
        val detail = parsed.data!!
        assertEquals(24.0, detail.result.aiDraftRawMarks!!, 0.01)
        assertEquals(80.0, detail.result.aiDraftPercentage!!, 0.01)
        assertEquals(12, detail.result.aiCheckedCount)
        assertEquals(2, detail.questions.first().markingCriteria?.size)
        assertEquals("Clear and accurate definition.", detail.questions.first().aiFeedback)
    }

    @Test
    fun loginAndExams_decodeCleanly() {
        val loginRaw = """
            {
              "success": true,
              "student": {
                "studentId": "stu-1",
                "studentCode": "STU-000003",
                "rollNumber": "08-2627-002",
                "classId": "cls-8",
                "classNumber": 8,
                "name": "Azlan Ansari",
                "role": "STUDENT"
              }
            }
        """.trimIndent()
        val login = json.decodeFromString<StudentLoginResponse>(loginRaw)
        assertTrue(login.success)
        assertEquals("Azlan Ansari", login.student?.name)
        assertEquals(8, login.student?.classNumber)

        val examsRaw = """
            {
              "success": true,
              "available": [
                {
                  "assignmentId": "asgn-1",
                  "examId": "exam-1",
                  "title": "Light Test",
                  "subjectName": "Physics",
                  "className": "Class 8",
                  "durationMinutes": 30,
                  "totalQuestions": 10,
                  "totalMarks": 15.0,
                  "activeAttemptId": "att-active-1"
                }
              ],
              "completed": [
                {
                  "assignmentId": "asgn-2",
                  "examId": "exam-2",
                  "title": "Endocrine Test",
                  "subjectName": "Biology",
                  "durationMinutes": 30,
                  "totalQuestions": 23,
                  "totalMarks": 30.0
                },
                {
                  "assignmentId": "asgn-3",
                  "examId": "exam-3",
                  "title": "Force & Pressure",
                  "subjectName": "Physics",
                  "durationMinutes": 30,
                  "totalQuestions": 15,
                  "totalMarks": 20.0
                }
              ]
            }
        """.trimIndent()
        val exams = json.decodeFromString<StudentExamsResponse>(examsRaw)
        assertTrue(exams.success)
        assertEquals("exam-1", exams.available.first().resolvedExamId)
        assertEquals("att-active-1", exams.available.first().resolvedActiveAttemptId)
        assertEquals("asgn-2", exams.completed[0].uniqueKey)
        assertEquals("asgn-3", exams.completed[1].uniqueKey)
    }

    @Test
    fun feeOverviewAndInitiation_decodeCleanly() {
        val overviewRaw = """
            {
              "success": true,
              "overview": {
                "feesActive": true,
                "hasConfiguredFee": true,
                "feeStartDate": "2026-04-01T00:00:00.000Z",
                "maskedAmount": "••••",
                "cycles": [
                  {
                    "billingMonth": "2026-12",
                    "label": "December 2026",
                    "dueDate": "2026-12-30T12:00:00.000Z",
                    "status": "PENDING",
                    "canPay": true,
                    "isLate": false,
                    "maskedAmount": "••••"
                  }
                ],
                "receipts": [
                  {
                    "id": "pay-1",
                    "receiptNumber": "ML-FEE-202611-001",
                    "label": "November 2026",
                    "amount": 1500,
                    "currency": "INR",
                    "status": "VERIFIED"
                  }
                ]
              }
            }
        """.trimIndent()
        val overview = json.decodeFromString<FeeOverviewResponse>(overviewRaw).overview
        assertTrue(overview.feesActive)
        assertEquals(1, overview.cycles.size)
        assertEquals("ML-FEE-202611-001", overview.receipts.first().receiptNumber)

        val initRaw = """
            {
              "success": true,
              "payment": {
                "billingMonth": "2026-12",
                "label": "December 2026",
                "dueDate": "2026-12-30T12:00:00.000Z",
                "isLate": false,
                "amount": 1500,
                "currency": "INR",
                "payeeName": "Modern Learners",
                "upiId": "ohola@axisb",
                "upiUrl": "upi://pay?pa=ohola@axisb&am=1500",
                "gpayUrl": "tez://upi/pay?pa=ohola@axisb&am=1500",
                "phonePeUrl": "phonepe://pay?pa=ohola@axisb&am=1500",
                "gatewayEnabled": true
              }
            }
        """.trimIndent()
        val checkout = json.decodeFromString<FeeInitiationResponse>(initRaw).payment
        assertEquals("tez://upi/pay?pa=ohola@axisb&am=1500", checkout.gpayUrl)
        assertEquals("phonepe://pay?pa=ohola@axisb&am=1500", checkout.phonePeUrl)
        assertTrue(checkout.gatewayEnabled)
    }

    @Test
    fun homeworkOverviewAndAttendanceWrapper_decodeCleanly() {
        val hwRaw = """
            {
              "success": true,
              "metrics": {
                "totalAssigned": 2,
                "completedCount": 1,
                "pendingCount": 1,
                "expiredCount": 0,
                "completionRate": 50.0,
                "averageScorePercentage": 80.0,
                "isMathsOnly": false
              },
              "assignments": [
                {
                  "id": "hw-1",
                  "title": "Daily Maths MCQ: Linear Equations",
                  "subjectName": "Mathematics",
                  "topicTitle": null,
                  "triggerType": "DAILY_MATHS_MCQ",
                  "assignedDayKey": "2026-12-11",
                  "status": "PENDING",
                  "totalQuestions": 1,
                  "maxMarks": 1,
                  "score": 1.0,
                  "assignedAt": "2026-12-11T00:00:00.000Z",
                  "dueAt": "2026-12-13T00:00:00.000Z",
                  "questions": [
                    {
                      "id": "HW-Q1",
                      "text": "Solve 3x + 7 = 16",
                      "marks": 1,
                      "options": [
                        { "id": "A", "text": "x = 2" },
                        { "id": "B", "text": "x = 3" },
                        { "id": "C", "text": "x = 4" },
                        { "id": "D", "text": "x = 5" }
                      ]
                    }
                  ]
                }
              ]
            }
        """.trimIndent()
        val hw = json.decodeFromString<HomeworkOverviewResponse>(hwRaw)
        assertTrue(hw.success)
        assertEquals(1, hw.metrics.pendingCount)
        assertEquals("hw-1", hw.assignments.first().id)
        assertEquals("B", hw.assignments.first().questions.first().options[1].id)

        val attRaw = """
            {
              "success": true,
              "data": {
                "studentInfo": { "id": "stu-1", "name": "Awesh Ansari", "studentCode": "STU-000011", "rollNumber": "07-2627-002", "className": "Class 7" },
                "summary": { "attendancePercentage": 100.0, "totalSessions": 1, "presentCount": 1, "lateCount": 0, "absentCount": 0, "isLowAttendance": false },
                "selfCheckInAvailable": true,
                "todayKey": "2026-12-11",
                "todayRecord": { "id": "rec-1", "sessionId": "s-1", "status": "PRESENT", "method": "STUDENT_CHECKIN" },
                "recentRecords": []
              }
            }
        """.trimIndent()
        val att = json.decodeFromString<AttendanceResponse>(attRaw).resolvedData
        assertEquals("2026-12-11", att.todayKey)
        assertTrue(att.selfCheckInAvailable)
        assertEquals("PRESENT", att.todayRecord?.status)
        assertEquals(1, att.summary?.presentCount)
    }
}
