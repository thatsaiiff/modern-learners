# Modern Learners Project Audit Report

**Audit Date**: October 15, 2026  
**Project**: Modern Learners — Saif Classes  
**Repository**: ~/Downloads/Modern_Learners  
**PRD**: docs/PRD.md  
**Scope**: AI Evaluation of Subjective Answers + Question-Level Mark Correction

---

## A. AI Evaluation Status

**Status: PARTIALLY IMPLEMENTED**

The application has a **complete AI evaluation engine** that can evaluate subjective answers, but it does **not** automatically publish official results from AI-proposed marks without teacher review. The system is designed with a teacher-review gate that must be passed before AI marks become official.

**Key components existing:**
- `lib/services/subjective-evaluation.service.ts` — Core AI evaluation engine
- `lib/services/handwritten-evaluation.service.ts` — Handwritten (AI-01I) evaluation pipeline
- `lib/services/teacher-review.service.ts` — Teacher review and approval workflow
- `lib/ai/evaluation/types.ts` — Zod response schema with marks clamping
- `lib/ai/evaluation/prompts.ts` — System prompts for evaluation
- `lib/ai/config.ts` — AI gateway configuration with model routes
- `app/api/admin/submissions/[submissionId]/evaluate/route.ts` — API endpoint to trigger evaluation
- `lib/models/prisma/` — Database models: `SubjectiveSubmission`, `AIEvaluation`, `EvaluationJob`, `TeacherEvaluationReview`

**What works:**
- AI can propose marks for both typed (`AI-01C`) and handwritten (`AI-01I`) answers
- Marks are clamped to [0, maxMarks] with automatic clamping in the service
- Criteria-based evaluation with deductions, positive feedback, improvement suggestions
- Evaluation job lifecycle: QUEUED → PROCESSING → COMPLETED
- Persistent `AIEvaluation` records with full provenance (extractionId, mappingId for handwritten)
- Evaluation can be triggered manually via API

**What's missing for fully automatic AI evaluation:**
- **No auto-publish**: AI-proposed marks never become official without teacher review
- **No background worker**: Evaluation must be triggered explicitly via API
- **No auto-evaluate on submit**: Student submission does not automatically trigger AI evaluation
- **No partial-credit support in AI**: AI proposes a single holistic mark, not per-criterion partial marks (though the schema supports it)

---

## B. Exact Code Locations

| Feature | File/Path |
|---------|-----------|
| AI Evaluation Service | `lib/services/subjective-evaluation.service.ts` |
| Handwritten Evaluation Pipeline | `lib/services/handwritten-evaluation.service.ts` |
| Teacher Review Submission | `lib/services/teacher-review.service.ts` |
| AI Gateway Service | `lib/ai/gateway.service.ts` |
| Evaluation Types & Schema | `lib/ai/evaluation/types.ts` |
| Evaluation Prompts | `lib/ai/evaluation/prompts.ts` |
| API: Trigger Evaluation | `app/api/admin/submissions/[submissionId]/evaluate/route.ts` |
| API: Submit Teacher Review | `app/api/admin/reviews/[submissionId]/route.ts` |
| Database: SubjectiveSubmission | `prisma/schema.prisma` (model at line 737) |
| Database: AIEvaluation | `prisma/schema.prisma` (model at line 884) |
| Database: TeacherEvaluationReview | `prisma/schema.prisma` (model at line 884) |
| Database: EvaluationJob | `prisma/schema.prisma` (model at line 770) |
| Question Types (Subjective) | `lib/services/official-question-types.ts` (line 104) |
| Result Calculation | `lib/services/grading.service.ts` (line 306) |

---

## C. Current Subjective Grading Workflow

### When a student submits an exam with subjective questions:

1. **Submit attempt** (`exam-attempt.service.ts:submitAttempt`):
   - `materialiseTypedSubmissions()` creates `SubjectiveSubmission` rows with `TYPED_TEXT` format for each subjective question the student answered
   - `evaluateAndCreateResult()` is called to compute the result

2. **Result calculation** (`grading.service.ts:evaluateAndCreateResult`):
   - For each `attemptQuestion`:
     - If the question is subjective (snapshot type = `short_answer`/`long_answer` OR a `SubjectiveSubmission` exists):
       - Look up the `SubjectiveSubmission` for that question
       - Look up the `TeacherEvaluationReview` for that submission
       - **If review exists with `APPROVED` action**: use `review.officialMarks` as the final mark
       - **If review exists with `MODIFIED` action**: use `review.officialMarks`
       - **If no review OR review is `REJECTED`**: mark = 0 (fail closed)
     - If the question is not subjective: use `evaluateQuestionAnswer()` deterministic grading
   - Sum `finalMark` values into `rawMarks`
   - Calculate `percentage`, `grade`, `passed`

3. **Official result gate** (`result-eligibility.service.ts:isAttemptSubjectiveReviewComplete`):
   - Publishes result as `isOfficial: true` only when **every** subjective question has at least one `TeacherEvaluationReview`
   - If any subjective question lacks a review, the result is **not** official (remains draft or gets flagged)

4. **Teacher review** (`teacher-review.service.ts:submitTeacherReview`):
   - Teacher calls `POST /api/admin/reviews/[submissionId]` with `action: APPROVED/MODIFIED/REJECTED`
   - Provides `officialMarks` (0 to maxMarks) and `reason` (required for REJECTED)
   - Creates `TeacherEvaluationReview` record
   - Calls `evaluateAndCreateResult()` to recompute the result

### The critical invariant:
> **AI-proposed marks are NEVER official**. They are only proposals. The teacher must explicitly review and approve/modify/reject each subjective submission before the result can be published as official.

---

## D. Missing AI Functionality

### What must be implemented to evaluate written answers automatically:

1. **Auto-evaluate on exam submit** — Currently, AI evaluation must be triggered manually via `POST /api/admin/submissions/[id]/evaluate`. There is no automatic evaluation when a student submits an exam with subjective questions.

2. **Student-typed answer submission path** — The typed answer path (`Typed_Text` submissions) exists but is never created from student actions. Only the handwritten upload path creates submissions. A student typing answers in the exam interface would need a mechanism to create `TYPED_TEXT` `SubjectiveSubmission` rows.

3. **Background evaluation worker** — The system has the evaluation engine but no scheduled job/cron to process pending evaluation jobs. Evaluation must be triggered manually or via API.

4. **Auto-publish after teacher review** — After a teacher submits a review, the system already calls `evaluateAndCreateResult()` to recompute, but the UI/ workflow for teachers to review and approve marks is not fully implemented.

5. **Handwritten answer extraction integration** — For handwritten documents, the AI-01I pipeline (Steps B→D→E) is complete, but it requires:
   - Student uploads a document → creates `SubmissionDocument` + `SubjectiveSubmission`
   - AI-01G extracts blocks → creates mapping
   - AI-01H matches mapping → ensures `MATCHED` status
   - AI-01I evaluates the matched answer
   - Teacher reviews the AI proposal

6. **Reference answer support** — The evaluation system supports `[REFERENCE / MODEL ANSWER]` in prompts (via `referenceAnswer` input parameter), but the PRD example questions would need reference answers stored in the question snapshots or exam questions.

7. **Partial-credit AI output** — The AI proposes a holistic `proposedMarks` value. While the schema supports criteria-level breakdown (`criteriaEvaluations`), the AI is prompted to give a single score. Partial credit within a question would need either:
   - AI to propose partial marks per criterion, or
   - Teacher to adjust the proposed marks during review

---

## E. Question-Level Correction Status

**Status: NOT IMPLEMENTED for question-level**

The application has **result-level correction** but **not question-level mark correction**.

### Current state:

**What exists:**
- `CorrectResultMarks()` in `grading.service.ts:736` — Admin can correct the overall `rawMarks`, `percentage`, `grade`, and `passed` status of a result
- Audit logging for result corrections (`RESULT_CORRECTED`)
- Validation: corrected marks must be between 0 and `maximumMarks`
- Audit trail: records `oldValue`, `newValue`, `correctedBy`, `correctedAt`

**What's missing:**
- **No question-level marks storage** — `AttemptAnswer` rows have `marksAwarded` but these are set by deterministic grading at submit time, not stored as editable per-question marks
- **No UI for question-level correction** — No API route, no page component
- **No database fields** — `TeacherEvaluationReview` has `officialMarks` but this is at the submission level, not per-question
- **No per-question audit** — No way to record which question was corrected, from what to what

### Question-level marks that exist in the database:

| Record | Contains |
|--------|----------|
| `AttemptAnswer` | `marksAwarded` (set by deterministic grading, not teacher-editable) |
| `AIEvaluation` | `proposedMarks` (AI proposal, read-only) |
| `TeacherEvaluationReview` | `officialMarks` (teacher-adjusted, at submission level, not per-question) |

---

## F. Existing Result Correction

### How `correctResultMarks` works:

**Location**: `grading.service.ts:736`

**What it does:**
1. Fetches the existing `Result` record
2. Validates `rawMarks` is between 0 and `maximumMarks`
3. Recalculates `percentage`, `grade`, `passed` using `determineGrade()`
4. Updates the `Result` row with new values
5. Logs audit record with `oldValue` and `newValue`
6. Calls `updateOfficialAttemptSelection()` to recompute the "official" attempt

**What it DOES NOT do:**
- ❌ Does NOT update per-question marks
- ❌ Does NOT recalculate question-level totals
- ❌ Does NOT update leaderboards or analytics in real-time (they would reflect on next query)
- ❌ Does NOT propagate to student dashboards immediately (cached)

### Preserving the existing feature:

The existing `correctResultMarks` must continue to work as-is. Any new question-level correction feature should:
- **Not override** `correctResultMarks` — they are separate workflows
- ** coexist** — question-level corrections should be additive or alternative, not replacement
- ** Maintain audit** — both flows should write audit records
- ** Not break** existing result calculations

---

## G. Recommended Implementation Architecture

### AI Evaluation + Teacher Review Flow:

```
Student submits exam
        ↓
materialiseTypedSubmissions creates SubjectiveSubmission rows (TYPED_TEXT format)
        ↓
evaluateAndCreateResult called
        ↓
For subjective questions:
  - If no TeacherEvaluationReview exists → result NOT official (isOfficial: false)
  - If review exists → use review.officialMarks
        ↓
Teacher reviews via UI:
  - Sees AI proposed marks
  - Adjusts marks if needed (MODIFIED action)
  - Calls submitTeacherReview(action: MODIFIED, officialMarks: newValue)
        ↓
evaluateAndCreateResult recomputes:
  - Uses review.officialMarks instead of 0
  - Result becomes official if all reviews complete
        ↓
Student sees final result with teacher-adjusted marks
```

### Question-Level Mark Correction Flow:

```
Teacher accesses exam results
        ↓
Views per-question breakdown:
  - Question index, type, max marks
  - AI proposed marks (if subjective)
  - Teacher's current official marks (if reviewed)
  - Difference (official - proposed)
        ↓
Teacher adjusts marks for one question:
  - Calls PATCH /api/exam-attempts/[attemptId]/questions/[questionId]/marks
  - Provides new marks (0 to maxMarks)
        ↓
Backend:
  - Updates the relevant record:
    * If subjective: TeacherEvaluationReview.officialMarks (for that submission)
    * If objective: AttemptAnswer.marksAwarded
  - Recalculates result totals
        ↓
Result automatically recalculated:
  - rawMarks adjusted by delta
  - percentage, grade, passed recalculated
  - Audit record written
        ↓
All dashboards/leaderboards/exports reflect new totals
```

### Key Design Decisions:

1. **Keep AI marks separate from teacher marks** — `AIEvaluation.proposedMarks` stays as-is; `TeacherEvaluationReview.officialMarks` is the teacher's adjustment. Never overwrite AI proposal with teacher mark in the AI record.

2. **Student answers are immutable** — `SubjectiveSubmission.typedContent` / `SubmissionDocument` never modified. Only marks are adjusted via teacher review.

3. **Teacher marks take precedence** — When calculating official result, if a `TeacherEvaluationReview` exists with `APPROVED` or `MODIFIED` action, use `officialMarks`; otherwise use AI proposal or 0.

4. **Partial credit support** — The schema already supports `criteriaEvaluations` with per-criterion `awardedMarks`. The AI can propose these, and the teacher can adjust individual criteria marks during review.

5. **Audit every change** — Every mark adjustment (AI proposal, teacher review, result correction) must write an audit record.

---

## H. Implementation Plan

### Phase 1: Foundation (already partially done)

| Task | Status |
|------|--------|
| AI evaluation engine ✓ | Already implemented |
| Teacher review workflow ✓ | Already implemented (API + service) |
| Result correction ✓ | Already implemented |
| Question-level marks storage | ❌ Missing |

### Phase 2: Question-Level Mark Correction

**Database migrations** (new fields or new models):
1. Add `marksAwarded` editable field to `AttemptAnswer` — or better, add a new `QuestionMarksAdjustment` model
2. Add `questionMarks` column to track teacher-adjusted marks per question

**Backend API routes**:
1. `PATCH /api/exam-attempts/[attemptId]/result/[resultId]/question/[questionId]/marks`
   - Validates teacher role/authorization
   - Updates `AttemptAnswer.marksAwarded` or creates `TeacherEvaluationReview` entry
   - Recalculates result totals
   - Writes audit log

**Frontend changes**:
1. Question-level marks display in `getResultDetails` response
2. Editable mark fields next to each question in result view
3. "Save marks" button per question
4. Confirmation dialog before saving

**Tests**:
1. Test marking one question changes total marks
2. Test marking changes grade/passed status
3. Test audit history preserved
4. Test MCQ questions handled differently (already deterministic)
5. Test subjective questions can be adjusted
6. Test result correction still works alongside

### Phase 3: Auto-AI Evaluation on Submit

**Backend changes**:
1. In `exam-attempt.service.ts:submitAttempt`, after `materialiseTypedSubmissions`, automatically create evaluation jobs for subjective questions
2. Or: call `subjectiveEvaluationService.evaluateSubmissionDirect()` for each subjective submission
3. Or: background worker processes pending `EvaluationJob` rows

**Configuration**:
1. Exam-level setting: "Auto-evaluate subjective answers on submit"
2. Default: OFF (manual review required for safety)
3. Optional: "Allow AI to propose marks, teacher must approve"

**Tests**:
1. Test auto-evaluation creates evaluation jobs
2. Test auto-evaluation does not publish result until teacher review
3. Test manual override still works

### Phase 4: Student-Typed Answer Submission

**Frontend changes**:
1. Exam interface: students can type answers for subjective questions
2. "Save answer" auto-saves typed content to `SubjectiveSubmission.typedContent`
3. On submit, `materialiseTypedSubmissions` creates the rows

**Tests**:
1. Test student can type and submit subjective answers
2. Test typed answers create `TYPED_TEXT` submissions
3. Test results gate requires reviews for typed answers too

---

## I. Acceptance Tests

### Test Suite for AI Evaluation + Question Correction

```typescript
// 1. Partial credit on subjective questions
it(" awards partial marks when AI proposes and teacher reviews", async () => {
  // Setup: exam with subjective question, student submits partial answer
  // AI proposes 3/5 marks
  // Teacher reviews with MODIFIED, officialMarks: 4
  // Result: rawMarks includes 4 instead of 0
  // Percentage, grade, passed all recalculated
});

// 2. Maximum mark validation
it(" prevents marks exceeding question maximum", async () => {
  // Teacher tries to set officialMarks: 7 on a question with maxMarks: 5
  // Validation error thrown
});

// 3. Result recalculation after question correction
it(" automatically recalculates total marks after question adjustment", async () => {
  // Exam with 4 questions, each 5 marks
  // Teacher adjusts question 2 from 2 to 3
  // Result: rawMarks increases by 1, percentage updates, grade may change
});

// 4. Audit history preservation
it(" records question mark corrections in audit log", async () => {
  // Correction made
  // Audit log shows: oldMarks: 2, newMarks: 3, teacherId, timestamp, reason
});

// 5. Result correction coexistence
it(" result-correction still works after question-level adjustments", async () => {
  // Question marks adjusted
  // Admin calls correctResultMarks with new rawMarks
  // Result updates correctly, not overwriting question adjustments
});

// 6. MCQ questions handled differently
it(" MCQ marks cannot be changed via question correction (already deterministic)", async () => {
  // Attempt MCQ question, try to adjust marks
  // Either: silently ignored, or error with appropriate message
  // System explains MCQ are auto-graded
});

// 7. Leaderboards consistency
it(" leaderboards reflect question mark corrections", async () => {
  // After question marks adjusted
  // Leaderboard query shows updated totals
  // (May have slight delay if cached, but eventual consistency)
});

// 8. Export consistency
it(" PDF/CSV exports reflect corrected question marks", async () => {
  // After adjustments
  // Report exports show new totals, percentages, grades
);
```

---

## J. Final Verdict

### Answers to Explicit Questions:

#### 1. Can I currently upload a subjective paper and have AI evaluate students' written answers automatically?

**Answer: NO, not automatically.**

**What exists:**
- The AI evaluation engine is fully functional (`subjective-evaluation.service.ts`)
- Handwritten documents can be evaluated via `evaluateHandwrittenSubmissionDirect()`
- Admin can trigger evaluation manually via `POST /api/admin/submissions/[id]/evaluate`
- AI can propose marks, provide criteria breakdown, feedback, and deductions
- Evaluation job lifecycle is complete (QUEUED → PROCESSING → COMPLETED)

**What's missing:**
- ❌ **No auto-evaluation on student submission** — AI is never triggered when a student submits an exam
- ❌ **No auto-publish** — AI marks never become official without teacher review (this is by design)
- ❌ **No student-typed answer path** — Only handwritten upload creates submissions; typed answers in exam interface don't create submissions
- ❌ **No background processing** — Evaluation must be triggered explicitly via API

**Exact missing pieces:**
- API endpoint to auto-evaluate all subjective submissions for an attempt
- Integration in `submitAttempt` to trigger evaluation after materialiseTypedSubmissions
- Student UI for typing answers (currently only handwritten upload works)
- Cron/job or background worker to process pending evaluation jobs

---

#### 2. If not, exactly what is missing?

To have fully automatic AI evaluation of written answers:

1. **Exam submit integration** — In `exam-attempt.service.ts:submitAttempt`, after `materialiseTypedSubmissions`, automatically:
   - Create `EvaluationJob` rows for each subjective submission, OR
   - Call `subjectiveEvaluationService.evaluateSubmissionDirect(submissionId)` for each

2. **Student-typed answer mechanism** — Frontend component for students to type answers in the exam interface, which creates `SubjectiveSubmission` rows with `TYPED_TEXT` format

3. **Auto-evaluate config** — Exam-level setting to control whether AI auto-evaluates on submit (default: OFF for safety)

4. **Teacher review gate preservation** — Even with auto-evaluation, the teacher review step must remain to publish as official (the `isAttemptSubjectiveReviewComplete` gate)

5. **Background job processing** — If not inline, a mechanism to process pending `EvaluationJob` rows (cron, webhook, or manual trigger)

---

#### 3. Can I currently correct marks for individual questions?

**Answer: NO, not directly.**

**What exists:**
- `AttemptAnswer.marksAwarded` — set by deterministic grading at submit time, not editable
- `TeacherEvaluationReview.officialMarks` — teacher can adjust marks for a subjective submission, but this is at the submission level (one review per submission), not per-question
- `correctResultMarks()` — admin can correct the overall result marks, but this is result-level, not question-level

**What's missing:**
- ❌ **No per-question editable marks UI** — No API or frontend to adjust individual question marks
- ❌ **No per-question mark storage** — Database doesn't have a writable per-question mark field that survives result recalculation
- ❌ **No question-level correction API** — No route like `PATCH /questions/[id]/marks`
- ❌ **No audit for question corrections** — No way to track who changed what mark and when at the question level

**How to implement (see Section H):**
- Option A: Add editable `marksAwarded` to `AttemptAnswer` rows (works for objective + some subjective)
- Option B: Use existing `TeacherEvaluationReview.officialMarks` per submission (already exists, just needs UI)
- Option C: New `QuestionMarksAdjustment` model to track per-question adjustments with audit

---

#### 4. If not, exactly what must be added?

To implement question-level mark correction while preserving existing functionality:

**Database changes:**
1. Make `AttemptAnswer.marksAwarded` editable (currently set by grading, but Prisma allows updates)
2. Or create `TeacherEvaluationReview` with per-question mapping (already exists, needs UI)
3. Or add new `QuestionMarksAdjustment` model: `id`, `attemptId`, `examQuestionId`, `adjustedMarks`, `reason`, `adjustedBy`, `adjustedAt`

**Backend API changes:**
1. `PATCH /api/exam-attempts/[attemptId]/results/[resultId]/questions/[questionId]/marks`
   - Authorization: teacher or admin role
   - If subjective question: creates/updates `TeacherEvaluationReview.officialMarks` for that submission
   - If objective question: updates `AttemptAnswer.marksAwarded`
   - Recalculates `Result.rawMarks`, `percentage`, `grade`, `passed`
   - Writes audit log entry: `QUESTION_MARK_ADJUSTED`
   - Triggers result re-publication if needed

**Frontend changes:**
1. In result detail view, show per-question marks with editable fields
2. "Adjust marks" button per question (visible to teachers/admins)
3. Confirmation dialog with min/max validation (0 to question's maxMarks)
4. Success toast showing new total and grade change

**Integration with existing flows:**
- `correctResultMarks()` continues to work — it adjusts the overall result mark, question-level adjustments are separate
- Teacher review workflow (`submitTeacherReview`) still works — question-level adjustment can create/modify a review record
- Audit logs preserved for all changes
- Leaderboards and analytics eventually reflect new totals

---

#### 5. What is the recommended order of implementation?

**Priority 1: Question-Level Mark Correction (Safer, uses existing infrastructure)**

1. ✅ Make `AttemptAnswer.marksAwarded` editable via API (or use existing `TeacherEvaluationReview`)
2. ✅ Build API route `PATCH /api/exam-attempts/[attemptId]/results/[resultId]/questions/[questionId]/marks`
3. ✅ Frontend: editable marks in result view
4. ✅ Audit log for question mark adjustments
5. ✅ Tests for partial credit, max validation, result recalculation
6. ✅ Verify `correctResultMarks` still works alongside

**Priority 2: Auto-AI Evaluation on Submit (Higher risk, more changes)**

7. ✅ Integration in `submitAttempt` to trigger AI evaluation for subjective questions
8. ✅ Student-typed answer mechanism in exam interface
9. ✅ Auto-evaluate config per exam
10. ✅ Teacher review gate preserved (AI proposes, teacher approves)
11. ✅ Background job processing for evaluation jobs
12. ✅ Tests for auto-evaluation, review gate, result publication

**Priority 3: Advanced Features (After core works)**

13. ✅ AI partial-credit per criterion
14. ✅ Student answer immutability enforcement
15. ✅ Leaderboard/analytics real-time update on mark adjustment
16. ✅ Export (PDF/CSV/Excel) consistency after corrections
17. ✅ Advanced analytics with question-level insights

**Rationale**: Question-level correction is lower risk because it uses existing `TeacherEvaluationReview` model and `correctResultMarks` pattern. Auto-AI evaluation requires changes to the submit flow, which is more complex and has more edge cases. Start with correction, then add auto-evaluation.

---

### Summary

The application has a **sophisticated AI evaluation engine** that can evaluate subjective answers with marking, criteria breakdown, feedback, and deductions. However:

1. **AI evaluation is not automatic** — must be triggered manually via API
2. **Teacher review is required** for AI marks to become official (design gate, not bug)
3. **Question-level mark correction does not exist** — only result-level correction works
4. **The architecture is well-designed** with clear separation between AI proposals, teacher reviews, and official results
5. **Existing result correction feature is preserved** and works well

The recommended path is to **implement question-level mark correction first** (using the existing `TeacherEvaluationReview` infrastructure), then **add auto-AI evaluation on submit** as a configurable feature.

All the database models, APIs, and service functions exist; what's missing is the **UI connections**, **API routes**, and **integration workflows** to make these features accessible to users.