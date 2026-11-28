import { NextResponse } from "next/server";

const LLMS_TXT = `# Modern Learners — Saif Classes

> Academic management, server-authoritative examination, and AI-assisted subjective evaluation platform for Classes 6–10.

## Architecture Overview
- Framework: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- Database: PostgreSQL via Prisma ORM
- Design System: "Calibrated Academic" (neutral ink surfaces, single indigo accent, 44px minimum touch targets) for portals; dark editorial theme scoped to \`/\`.

## Portals & Entry Points
- Public Landing: \`/\`
- Student Login: \`/auth/student-login\` (Roll Number + 4-digit PIN)
- Staff/Admin Login: \`/auth/admin-login\` (Username/Email + Password)
- Student Portal: \`/student\` (Exams, Results, Performance, Leaderboard, Attendance, Report Card, Practice)
- Practice Workspace: \`/practice\` (Self-paced drills, HTML exam import, isolated from official records)
- Admin Console: \`/admin\` (Students, Promotion, Question Bank, Question Papers, Exams, Results, Retakes, Attendance, Analytics, Settings)

## Official Question Types (7)
1. \`mcq\` — Single-choice objective
2. \`true_false\` — Boolean objective
3. \`multiple_correct\` — Multi-select objective (all-or-nothing)
4. \`numerical\` — Numeric with tolerance
5. \`fill_in_blank\` — Exact/normalized short text
6. \`short_answer\` — Subjective typed/handwritten
7. \`long_answer\` — Subjective typed/handwritten

## AI Evaluation Invariants
- AI evaluations (\`AIEvaluation.proposedMarks\`) are strictly advisory and never write directly to official \`Result\` scores.
- Official publication (\`Result.isOfficial = true\`) requires explicit teacher sign-off (\`TeacherEvaluationReview\`) for every subjective question.
- Practice domain (\`PracticePaper\`, \`PracticeAttempt\`, \`PracticeResult\`) is strictly isolated from official leaderboards, analytics, and report cards.

## Key API Endpoints
- \`POST /api/auth/student/login\` & \`POST /api/auth/admin/login\`
- \`POST /api/student/exams/[id]/start\`, \`POST /api/student/attempts/[id]/answers\`, \`POST /api/student/attempts/[id]/submit\`
- \`POST /api/admin/submissions/[submissionId]/evaluate\` — Run AI evaluation on one subjective submission
- \`POST /api/admin/results/[id]/evaluate-pending\` — Batch AI evaluation for pending subjective submissions on a result
- \`POST /api/admin/reviews/[submissionId]\` — Submit teacher approval/modification/rejection
- \`PATCH /api/results/[id]\` — Correct, void, or restore an official result
`;

export async function GET() {
  return new NextResponse(LLMS_TXT, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
