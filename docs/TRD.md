# Modern Learners — Saif Classes
# Technical Requirements Document (TRD) — V2

## 1. Document Scope & Purpose
This Technical Requirements Document (TRD) defines exact implementation contracts, data schemas, API endpoints, AI routing, pedagogical workflows, and mobile APK packaging requirements extending the V1 [PRD](file:///Users/saif/Downloads/Modern_Learners/docs/PRD.md) and [TAD](file:///Users/saif/Downloads/Modern_Learners/docs/TAD.md).

## 2. Authentication, Routing & Visual Contracts
| Requirement ID | Requirement | Target Route / Component | Verification |
|---|---|---|---|
| `TRD-UI-01` | Public landing renders only a single `Login` CTA (`/auth/student-login`) with no exposed Staff Login link | [landing-sections.tsx](file:///Users/saif/Downloads/Modern_Learners/components/landing/landing-sections.tsx), [manifest.ts](file:///Users/saif/Downloads/Modern_Learners/components/navigation/manifest.ts) | `tests/landing-page.test.ts` |
| `TRD-UI-02` | Dedicated `/staff` route serves Staff/Admin login | [app/staff/page.tsx](file:///Users/saif/Downloads/Modern_Learners/app/staff/page.tsx) | Route render + auth check |
| `TRD-UI-03` | Minimalist 3D WebGL Hero Book rendered in Three.js with texture fallback & reduced-motion guard | [hero-3d-book.tsx](file:///Users/saif/Downloads/Modern_Learners/components/landing/hero-3d-book.tsx) | `tests/landing-visual-system.test.ts` |
| `TRD-UI-04` | Dual Dark/Light Liquid Glass mode with Symbiote switch (`ThemeProvider` + `ThemeToggle`) | [theme-provider.tsx](file:///Users/saif/Downloads/Modern_Learners/components/ui/theme-provider.tsx), [globals.css](file:///Users/saif/Downloads/Modern_Learners/app/globals.css) | Browser & build verification |
| `TRD-UI-05` | Bulletproof high-contrast `.rb-btn*` button system in all modes | [button.tsx](file:///Users/saif/Downloads/Modern_Learners/components/ui/button.tsx) | Build + visual QA |

## 3. Syllabus Image Uploader, Mastery Tracker & Socratic ULTR Planner
### 3.1 Database Schema (`prisma/schema.prisma`)
- `SyllabusTopicStatus`: `NOT_STARTED`, `UNDERSTAND`, `LEARN`, `TEST`, `REPEAT`, `COMPLETED`, `HIGHLY_DOUBTFUL`, `NEEDS_IMPROVEMENT`, `NOT_UNDERSTOOD`
- `SyllabusPlan`: owned by `Student`, stores `title`, `subjectName`, `examTargetDate`, `dailyMinutes`, `rawExtraction`.
- `SyllabusTopic`: linked to `SyllabusPlan` & `Student`, stores `unitName`, `title`, `status`, `currentStage` (`INQUIRE`, `UNDERSTAND`, `LEARN`, `TEST`, `REPEAT`), `assignedDate`, `assignedTimeSlot`, `estimatedMinutes`, `studentNotes`, `youtubeQuery`, `completedAt`.

### 3.2 Pedagogical Engine (Socratic ULTR Loop)
1. **Inquire (Socrates' *Elenchus*)**: Diagnostic question exposes assumptions before passive reading.
2. **Understand**: AI conceptual breakdown + topic-matched YouTube video lesson.
3. **Learn (Feynman Teach-Back)**: Student note synthesis + status classification (`Highly Doubtful`, `Needs Improvement`, `Not Understood`, `Completed`).
4. **Test**: Practice quiz / question-set execution in isolated `PracticePaper` domain.
5. **Repeat**: Automatic spaced-repetition rescheduling (`Day +1 → Day +3 → Day +7 → Pre-Exam`) with assigned calendar dates & time windows until exam readiness >= 90%.

### 3.3 API Contracts
- `GET /api/student/syllabus` — Fetch student plans, topics, live readiness stats (`completionRate`, `leftCount`, `highlyDoubtfulCount`, `needsImprovementCount`, `notUnderstoodCount`).
- `POST /api/student/syllabus` — Ingest syllabus image (OmniRoute `MODEL_ROUTES.VISION`) or pasted outline text, generate `SyllabusPlan` + `SyllabusTopic` rows, and assign day/date/time study schedule.
- `PATCH /api/student/syllabus/topics/[topicId]` — Update status, Socratic stage, student notes, or assigned date/time slot.
- `POST /api/student/syllabus/[planId]/replan` — Recompute dates & time slots around updated `examTargetDate` / `dailyMinutes`.

## 4. AI Doubt Solver Chatbot, Help Center & YouTube Study Videos
- **AI Gateway**: Uses existing [gateway.service.ts](file:///Users/saif/Downloads/Modern_Learners/lib/ai/gateway.service.ts) backed by **OmniRoute API** (`OMNIROUTE_BASE_URL`, `OMNIROUTE_API_KEY`, `MODEL_ROUTES.REASONING` / `MODEL_ROUTES.AUTO`).
- **Endpoints**:
  - `GET /api/student/ai-tutor` — Returns student chat history (`StudentTutorMessage`), remaining daily quota, and doubtful syllabus topics.
  - `POST /api/student/ai-tutor` — Enforces daily quota (`AI_PRACTICE_QUOTA_CONFIG`), calls OmniRoute with Socratic or Direct mode system prompt, saves token/USD usage, and attaches topic-matched YouTube study/revision videos.
  - `GET /api/student/study-videos` — Returns curated Class 6–10 YouTube revision resources (with optional `YOUTUBE_API_KEY` live lookup + guaranteed structured topic search fallback).

## 5. AI Quotas, Cost Accounting & Evaluation Queue Worker
- `GET/PUT /api/admin/ai-usage` — Aggregates `AIEvaluation` + `StudentTutorMessage` token & USD spend alongside `AI_PRACTICE_QUOTA_CONFIG`.
- `POST /api/admin/evaluations/process-pending` — Batch-processes pending subjective submissions via `subjectiveEvaluationService.evaluateSubmissionDirect`, never bypassing `TeacherEvaluationReview`.

## 6. Post-Web Native Android APK Blueprint
- **Packaging**: Capacitor Android shell targeting the production HTTPS endpoint with native WebView (`capacitor.config.ts`).
- **Native Plugins Planned**: `@capacitor/camera` (syllabus & answer sheet capture), `@capacitor/local-notifications` (scheduled syllabus date/time study alerts), `@capacitor/preferences` (offline theme & session metadata), deep-link routing into `/student/syllabus` and `/student/tutor`.
