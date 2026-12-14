Yes — OpenCode + OmniRoute is enough to build this website, especially if you use it as the coding agent and give it a strong PRD/specification. But for a system this large, I would not ask OpenCode to build the entire thing in one prompt. We should give it the PRD, establish the architecture, then build it module-by-module and test each module.

Modern Learners — Saif Classes

Product Requirements Document (PRD) — V1

Product: Modern Learners — Saif Classes
Type: Tuition Academic Management & Student Performance Platform
Primary users: Admin/Teacher, Students
Future user: Parents
Primary device: Mobile-first web application
Initial cost target: ₹0 / free-tier hosting where practical

⸻

1. Product Vision

Modern Learners — Saif Classes will be a centralized academic platform where:

Students → receive assigned exams → take exams → receive instant results → performance is recorded → analytics identify strengths/weaknesses → teacher manages academic progress.

The system will eventually evolve into a complete tuition-management platform containing:

* Exams
* Question bank
* Performance analytics
* Attendance
* Homework
* Assignments
* Study material
* Parent dashboard
* AI subjective evaluation
* Notifications
* WhatsApp integration

However, V1 will concentrate on the academic examination and performance system.

⸻

2. Academic Structure

Classes

The platform initially supports:

* Class 6
* Class 7
* Class 8
* Class 9
* Class 10

Subjects

General:

* Mathematics
* Physics
* Chemistry
* Biology
* Computer

Class 9/10 Computer:

* BlueJ / Java

The subject system must be configurable so additional subjects can be created later.

⸻

3. Academic Sessions

Example:

2026–27

The platform maintains academic sessions.

At the end of the academic year, the system can automatically promote:

Class 6 → Class 7
Class 7 → Class 8
Class 8 → Class 9
Class 9 → Class 10

Students who complete Class 10 leave the active academic progression.

Rollback

Admin can manually roll a student back.

Example:

Student
2026–27 → Class 8
Promotion:
2027–28 → Class 9
Admin rollback:
2027–28 → Class 8

The system must preserve:

* Promotion history
* Rollback history
* Date
* Previous class
* New class
* Reason
* Admin who performed the action

Dashboard statistic:

Students rolled back this academic year: 3

⸻

4. Student Identity

Students receive a permanent internal Student ID.

Example:

STU-000001

This never changes.

The academic roll number is separate.

⸻

5. Roll Number System

The user prefers:

06 2627 001

Conceptually:

06     = Class
2627   = Academic session
001    = Roll number

Example:

06-2627-001

Class 8:

08-2627-001

Class 10:

10-2627-001

If more than 99 students exist:

06-2627-101

If 1,000+ students eventually exist, the numeric roll portion can expand without changing the Student ID architecture.

The system should generate these automatically.

⸻

6. Student Profile

Each student has:

Permanent Student ID
Name
Current Roll Number
Class
Section (optional)
Academic Session
Password/PIN
Status
Date Joined
Profile Photo (optional)

Status

* Active
* Inactive
* Archived

Students leaving tuition are deactivated, not deleted.

Historical records remain intact.

⸻

7. Student Authentication

Students login using:

Roll Number + 4-digit numeric PIN

Example:

Roll Number:
08-2627-017
PIN:
••••

After login, the system identifies the student through the permanent Student ID.

The student should not be able to enter another student’s roll number after authentication.

⸻

8. Admin / Teacher Authentication

V1:

Admin account

Architecture must support multiple teachers later.

Roles:

ADMIN
TEACHER
STUDENT
PARENT (future)

Admin has full control.

Teacher permissions can be introduced later without redesigning the database.

⸻

9. Exam Creation

Admin can create an examination.

Fields:

Exam Name
Class
Subject
Chapter
Topics
Description
Instructions
Total Questions
Total Marks
Passing Percentage
Duration
Exam Start Date
Exam Start Time
Exam End Date
Exam End Time
Negative Marking
Question Randomization
Option Randomization
Maximum Attempts
Result Visibility
Question/Answer Explanation Visibility

⸻

10. HTML Exam Upload

Admin can upload a prepared HTML question paper.

The HTML must contain machine-readable:

* Question
* Options
* Correct answer
* Marks
* Question ID
* Topic
* Difficulty
* Question type

The platform parses the uploaded HTML.

Admin then confirms:

Class: 8
Subject: Physics
Chapter: Work Energy Power

and assigns the exam.

⸻

11. Question Bank Architecture

Even though complete question-bank management can be expanded later, V1 database architecture must support it.

Structure:

Class
 ↓
Subject
 ↓
Chapter
 ↓
Topic
 ↓
Question
 ↓
Question Type
 ↓
Difficulty
 ↓
Answer
 ↓
Marks

Question types:

V1

* MCQ
* True/False
* Multiple correct
* Numerical

Future

* Short answer
* Long answer
* Image-based
* Diagram-based

⸻

12. Question Tags

Each question can have:

Topic
Chapter
Difficulty
Question Type
Marks

Difficulty:

* Easy
* Medium
* Hard

This enables advanced analytics later.

⸻

13. Exam Assignment

When Admin selects:

Class 8

the system automatically selects all active Class 8 students.

Admin can deselect individual students.

Example:

☑ 08-2627-001 Rahul
☑ 08-2627-002 Armaan
☐ 08-2627-003 Zaid
☑ 08-2627-004 Sameer

The exam is assigned only to selected students.

⸻

14. Multiple Paper Sets

The system must support:

Set-based exams

Set A
Set B
Set C

and:

Randomized exams

Questions may be randomized per student.

Options may also be randomized.

The exact questions and option ordering shown to each student must be permanently recorded with the attempt.

⸻

15. Exam Scheduling

An exam has a login window.

Example:

Exam availability:
5:00 PM
       ↓
       ↓ Students can enter
       ↓
10:00 PM

A student must log in/start within this window.

However, the window does NOT mean:

“Student gets 5 hours to write the exam.”

Example:

Exam window:
5 PM – 10 PM
Exam duration:
90 minutes

Student starts at:

5:00 PM → gets 90 minutes

Student starts at:

8:30 PM → gets 90 minutes

Student starts at:

9:00 PM → gets 90 minutes

Student starts at:

10:01 PM → ❌ Cannot start

This matches your requirement.

Important edge case

If a student starts at 9:45 PM and has a 90-minute exam, the system should allow the full 90 minutes unless you specifically configure a hard exam-end time.

We should therefore have:

End exam at availability-window end? YES/NO

Default:

NO

⸻

16. Exam Timer

When student clicks:

START EXAM

the system:

1. Creates an attempt
2. Starts timer
3. Saves answers automatically
4. Records start time
5. Records expected submission time

Example:

Start: 8:30 PM
Duration: 90 minutes
Auto-submit:
10:00 PM

When timer reaches zero:

Automatically submit.

⸻

17. Auto-Save

Answers must automatically save.

For example:

Question 1 → saved
Question 2 → saved
Question 3 → saved

The student should not lose answers because of accidental navigation or a temporary network interruption.

Mobile experience is particularly important.

⸻

18. Exam Attempt

Default:

One attempt.

Student can request another attempt.

Workflow:

Student
 ↓
Request Retake
 ↓
Admin dashboard
 ↓
Approve / Reject
 ↓
If approved
 ↓
New attempt enabled

Admin can configure maximum attempts per exam.

⸻

19. Result Selection

If multiple attempts exist:

Admin chooses which attempt counts.

Options:

* First
* Latest
* Best
* Teacher-selected

The selected result is the result used for official performance analytics.

⸻

20. Grading

Default:

Percentage	Performance
100%	OP — Outstandingly Perfect
95–99%	Outstanding
90–94%	Excellent
80–89%	Pass
≤79%	Fail — Needs Improvement

Default passing:

80%

Everything is configurable.

Each exam stores its own grading rules.

Therefore changing the global grading system does not modify historical results.

⸻

21. Result Page

Immediately after submission, the student can see:

Score
Percentage
Grade
Pass/Fail
Correct answers
Wrong answers
Unanswered questions
Correct answer
Explanation
Time taken

Teacher controls whether these are visible for each exam.

⸻

22. Improvement Analysis

If a student fails or performs poorly, the system identifies relevant weak areas.

Example:

Physics — 64%
Strong:
✓ Work — 87%
✓ Energy — 82%
Needs Improvement:
⚠ Power — 58%
⚠ Numericals — 42%

Question tags make this possible.

⸻

23. Student Performance Dashboard

Student sees:

Overall Average
Pass Rate
Tests Attempted
Tests Passed
Tests Failed
Highest Score
Lowest Score
Outstanding Tests
Current Grade

Charts:

* Performance over time
* Subject performance
* Topic performance
* Recent tests
* Upcoming tests

⸻

24. Teacher Dashboard

Admin dashboard contains:

KPI Cards

Total Students
Active Students
Tests This Month
Upcoming Tests
Average Score
Overall Pass Rate
Outstanding Students
Students Needing Attention

Analytics

* Monthly test count
* Upcoming tests
* Pass/fail distribution
* Class performance
* Subject performance
* Topic performance
* Difficulty performance
* Individual student trends
* Attendance
* Students requiring intervention

⸻

25. Performance Trend Engine

The system should detect patterns.

Example:

92%
88%
84%
79%
73%

→ Performance declining

Another:

48%
55%
63%
71%
82%

→ Strong improvement

This should be presented as an analytical observation, not a permanent label attached to the student.

⸻

26. Leaderboards

You want multiple leaderboards.

Leaderboard A — Pass Rate

Rank
Student
Class
Pass Rate
Tests

Leaderboard B — Total Marks

Rank
Student
Class
Total Marks

Leaderboard C — Average Percentage

I recommend including this as well.

Rank
Student
Class
Average %

Filters:

All Classes
Class 6
Class 7
Class 8
Class 9
Class 10
All Subjects
Individual Subject
Month
Academic Year
Custom Range

Default visibility:

ON

But configurable through privacy settings.

⸻

27. Leaderboard Eligibility

Only assigned exams count.

A student shouldn’t be penalized for exams they weren’t assigned.

For total marks and average calculations, the system should record the eligible exam population separately.

⸻

28. Attendance

V1 includes attendance.

Two mechanisms:

Teacher attendance

Teacher can mark:

Present
Absent
Late

Student check-in

Student login/check-in can potentially mark attendance only if the teacher has enabled student attendance for that particular day/session.

Example:

Teacher:
Enable student check-in
10:00 AM → 11:00 AM

Students can then check in.

Otherwise:

Student cannot mark attendance themselves.

The system should record:

* Timestamp
* Student
* Class
* Session
* Method
* Teacher who enabled it

⸻

29. Attendance Dashboard

Student attendance: 94%
Present: 42
Absent: 2
Late: 1

Class-level:

Class 8
Average Attendance: 91%
Students below 75%:
5

⸻

30. Exam Calendar

Teacher sees:

September 2026
20 — Physics
22 — Mathematics
25 — Chemistry
28 — Biology

Students only see exams assigned to them.

Calendar includes:

* Exam
* Class
* Subject
* Start time
* End time
* Duration
* Status

⸻

31. Reporting

Exports:

Excel

Full performance dataset.

CSV

Raw data.

PDF

Individual student report.

Printable report card

Includes:

Modern Learners — Saif Classes
Student
Class
Session
Attendance
Subject Performance
Tests
Average
Pass Rate
Strengths
Areas for Improvement
Teacher Remarks

⸻

32. Future Parent Portal

Architecture supports:

Parent
 ↓
Linked Child
 ↓
Dashboard

Parent can eventually see:

* Attendance
* Tests
* Results
* Performance
* Improvement areas
* Upcoming exams
* Report cards

Parent accounts won’t need to be implemented in V1.

⸻

33. Future AI Evaluation

For subjective answers:

Question:
Explain why work can be negative.
Student:
[Long answer]

AI evaluates:

Suggested score: 7/10
Reason:
Student correctly explained...
Missing:
...
Teacher:
[ APPROVE 7/10 ]
[ EDIT SCORE ]

The teacher remains the final authority.

AI should never silently modify the official result.

⸻

34. Future WhatsApp

Potential notifications:

📢 New Physics test assigned.

⏰ Physics test starts at 5 PM today.

🎉 Result published — 18/20.

📊 Monthly performance report.

⚠️ Attendance has fallen below configured threshold.

WhatsApp integration can be added after the core platform works.

⸻

35. Future Modules

The database architecture should leave room for:

V2
├── Homework
├── Assignments
├── Study Material
└── Announcements
V3
├── Question Bank UI
├── AI Question Generation
├── AI Subjective Evaluation
└── Advanced Analytics
V4
├── Parent Portal
├── WhatsApp
├── Automated Reports
└── Fee Management

⸻

36. Recommended V1 Navigation

Admin

Dashboard
Students
├── All Students
├── Add Student
├── Classes
├── Promotion
└── Rollback History
Exams
├── All Exams
├── Create Exam
├── Upload HTML
├── Assignments
├── Retake Requests
└── Exam Calendar
Question Bank
├── Questions
├── Chapters
├── Topics
└── Difficulty
Results
├── All Results
├── Student Results
├── Class Results
└── Reports
Analytics
├── Overall
├── Students
├── Subjects
├── Topics
└── Trends
Attendance
Leaderboards
Reports
Settings
├── Classes
├── Subjects
├── Grading
├── Privacy
├── Exam Rules
└── System

⸻

37. Student Navigation

Dashboard
My Exams
├── Upcoming
├── Available
├── Completed
└── Retake Requests
My Results
My Performance
Leaderboard
Attendance
Profile

⸻

38. Mobile-first requirement

This is critical.

Students will probably use:

* iPhone
* Android phones
* Tablets
* Desktop

The exam interface should be designed mobile-first, not desktop-first.

Large touch-friendly buttons.

Minimal scrolling.

Clear timer.

Question navigation.

Progress:

12 / 30

Auto-save indicator:

✓ Saved

⸻

39. Security requirements

The system must prevent basic cheating/abuse as far as practical.

At minimum:

* Authentication required
* Students only see assigned exams
* Student cannot access another student’s account
* Student cannot modify results
* Student cannot change correct answers
* Exam attempt tied to Student ID
* Server-side score validation
* Timer validated server-side
* Results cannot be edited by students
* Admin actions logged
* Retake approval logged
* Promotion/rollback logged

We should not rely solely on frontend JavaScript for security.

⸻

40. The Technology Question — OpenCode + OmniRoute

Short answer: Yes.

Your OpenCode + OmniRoute setup can be used to build this.

But there is an important distinction:

OmniRoute is essentially giving OpenCode access to the model/provider.

It doesn’t itself provide:

* database
* hosting
* authentication
* file storage
* WhatsApp
* deployment

OpenCode will write the actual application.

So the complete stack needs:

OpenCode
   ↓
AI coding model via OmniRoute
   ↓
Frontend
Backend
Database
Authentication
Storage
Hosting

⸻

41. What I would ask OpenCode to build

I would not say:

“Build me this whole website.”

Instead:

Step 1

Give OpenCode the PRD.

Tell it:

Analyze this PRD and design the complete architecture. Do not code yet.

It should produce:

* architecture
* database schema
* API structure
* frontend structure
* authentication architecture
* exam engine architecture

Then we review it.

Step 2

Tell it:

Implement the database and backend.

Test.

Step 3

Build:

Authentication + Student Management.

Test.

Step 4

Build:

Exam upload + exam parser.

Test with your real HTML paper.

Step 5

Build:

Exam-taking engine + timer + autosave.

Test heavily.

Step 6

Build:

Results + grading.

Step 7

Build:

Dashboard + analytics.

Step 8

Build:

Leaderboards.

Step 9

Build:

Attendance.

Step 10

Build:

Reports/export.

Then polish the entire mobile UI.

⸻

42. One thing I strongly recommend

Don’t let OpenCode invent the HTML exam format.

We’ll create a formal Modern Learners Exam Format.

For example, your future AI prompt could simply be:

“Create a Class 8 Physics MCQ exam for Work, Energy & Power using the Modern Learners HTML Exam Format.”

OpenCode/another AI can generate the HTML.

Then you upload it.

That means your whole ecosystem becomes:

AI
 ↓
Modern Learners HTML
 ↓
Upload
 ↓
Exam Parser
 ↓
Database
 ↓
Students
 ↓
Results
 ↓
Analytics

That’s a very clean architecture.

⸻

43. And yes — we should build the Question Bank architecture now

Even though you said the question bank can come later, I wouldn’t make the mistake of designing V1 around HTML files only.

The HTML should be an import format.

The actual source of truth eventually becomes:

Database Question Bank

Then you can have both:

Upload HTML exam

and later:

Build Exam From Question Bank

This will make Modern Learners much more powerful.

⸻

44. Recommended development stages

I’d call them:

🟢 Phase 1 — Foundation

* Project setup
* Database
* Authentication
* Admin
* Student profiles
* Classes
* Academic sessions

🟢 Phase 2 — Exam Engine

* HTML upload
* Parser
* Exam creation
* Assignment
* Scheduling
* Timer
* Autosave
* Submission
* Retakes

🟢 Phase 3 — Academic Engine

* Automatic evaluation
* Grading
* Results
* Explanations
* Topic tagging
* Difficulty

🟢 Phase 4 — Analytics

* Student dashboard
* Teacher dashboard
* Subject analytics
* Topic analytics
* Trends
* Needs-attention system

🟢 Phase 5 — Leaderboards

* Pass rate
* Total marks
* Average percentage
* Filters
* Privacy settings

🟢 Phase 6 — Attendance

* Teacher attendance
* Student check-in
* Attendance reports

🟢 Phase 7 — Reports

* PDF
* Excel
* CSV
* Report cards

🟢 Phase 8 — Future

* Question bank UI
* Parents
* Homework
* AI evaluation
* WhatsApp
* Notifications

⸻

One final recommendation before we start

I would not freeze the UI yet.

First, let’s make three technical documents:

1. PRD — what the system must do ← we now have this
2. Technical Architecture Document — exactly how we’re going to build it
3. Modern Learners HTML Exam Specification — the exact format your uploaded papers must follow

Then we can give all three to OpenCode.

That will dramatically reduce the chance of OpenCode creating a beautiful-looking website whose underlying exam/result architecture becomes impossible to maintain later.

And yes: with your existing OpenCode + OmniRoute setup, this is absolutely a reasonable project to build with an AI coding agent. The key is to have the architecture and contracts defined first, rather than relying on the agent to invent the system while coding.

---

# V2 Product Expansion (Updated November 2026)

## 11. Security, Portal Routing & Liquid Glass Experience (UI v2)
- **Single Public Portal Entry**: Public landing page showcases a futuristic interactive 3D WebGL Book hero alongside a single high-contrast `Login` CTA (`/auth/student-login`). All staff/admin entry links are removed from public landing navigation.
- **Hidden Staff Endpoint (`/staff`)**: Faculty and administrators sign in via dedicated route `/staff` (or `/auth/admin-login`) with strict server-side HTTP-only session gating.
- **Dual Dark & Light Liquid Glass System**: System supports dark obsidian aurora (`default`) and clean light academic frosted glass, controlled everywhere via a persistent `<SymbioteToggle>` theme switcher (`Dark` / `Light`), React Bits shimmer/specular buttons (`.rb-btn`), and organic Symbiote ink-spread option animations.

## 12. End-to-End Student Mastery System (Socratic ULTR Loop)
Instead of passive rote memorization, Modern Learners guides students from initial topic intake through exam readiness using the **Socratic ULTR Mastery Cycle**:
1. **Inquire (Socratic *Elenchus*)**: Before diving into passive notes, students surface what they actually know and uncover gaps via AI Tutor diagnostic "Why?" prompts.
2. **Understand**: First-principles explanation paired with topic-matched **YouTube Study & Revision** videos and syllabus breakdown.
3. **Learn & Teach Back (Feynman Synthesis)**: Students synthesize notes in their own words and tag topics accurately (`Completed`, `Highly Doubtful`, `Needs Improvement`, `Not Understood`).
4. **Test (Active Retrieval)**: Attempt topic-focused questions in the isolated Practice domain or assigned live exams.
5. **Evaluate & Repeat (Spaced Repetition)**: Topics flagged `Not Understood`, `Highly Doubtful`, or `Needs Improvement` are prioritized into automated **Day +1 → Day +3 → Day +7 → Pre-Exam** review slots until mastery.

## 13. Syllabus Image Uploader, Completion Tracker & Smart Study Planner
- **Multimodal Syllabus Ingestion**: Students upload an image (or paste text) of their school/tuition syllabus; **OmniRoute Vision (`auto/vision`)** extracts units, chapters, and individual topics into a persistent `SyllabusPlan` & `SyllabusTopic` checklist.
- **Topic Health Tracking**:
  - Live **Completion Rate (%)** & **Topics Left** metrics.
  - Explicit doubt tagging by the student: `Completed`, `Understood`, `Needs Improvement`, `Highly Doubtful`, `Not Understood`.
- **Automated Schedule Assignment (Day, Date & Time)**:
  - Students specify an optional `Exam Target Date` and daily study minutes (`e.g. 60 min/day`).
  - The planner assigns concrete **calendar dates, weekday labels, and time blocks** (`e.g., Tue, Dec 2 · 6:00 PM – 6:45 PM`), scheduling `Not Understood` and `Highly Doubtful` topics earliest with spaced `Repeat` intervals.

## 14. AI Doubt Solver Chatbot, YouTube Study Revision & Help Hub (`/student/tutor`)
- **OmniRoute-Powered Student AI Tutor**: Context-aware Socratic & Direct tutoring chatbot powered by OmniRoute (`OMNIROUTE_BASE_URL` / `OMNIROUTE_API_KEY`), pre-loaded with the student's class (6–10), subject, and syllabus status (`Highly Doubtful` / `Not Understood` quick chips).
- **Topic-Matched YouTube Study & Revision Feeds**: Curated Class 6–10 Mathematics, Physics, Chemistry, Biology, and Computer Applications (BlueJ/Java) revision video playlists & quick search cards linked directly to syllabus topics and AI tutor answers.
- **Help & Exam Readiness Guide**: Built-in exam rules guide, PIN/check-in help, and troubleshooting FAQ.

## 15. AI Cost Accounting, Per-Student Quotas & Evaluation Queue Worker
- **Student AI Quotas (`AI_PRACTICE_QUOTA_CONFIG`)**: Admin-configurable daily AI tutor/syllabus query caps and monthly budget monitoring surfaced in `/admin/settings` and `/admin/analytics`.
- **Cross-Exam Teacher Evaluation Queue (`/admin/evaluations`) & Batch Worker**: Teachers review pending subjective answers across all exams in one workspace, run single or batch AI evaluation jobs (`POST /api/admin/evaluations/process-pending`), and adjust per-question marks (`PATCH /api/admin/results/[id]/questions/[questionId]/marks`). AI proposals remain strictly advisory until explicit teacher sign-off.

## 16. Post-Web Native Android APK Roadmap (Phase 9)
After web stabilization:
- Package the production platform into native **Android (`android-student`, `android-webapp`)** and **iOS (`ios-student`)** student wrappers.

---

# V3–V5 Platform Product Specification (December 2026 Live Baseline)

## 17. Self-Service Enrollment & Admin Approval Gate (`/enroll`, `/admin/students`)
- Public applicants submit their name, target ICSE class (6–10), email, phone number, WhatsApp opt-in preference, and chosen 4-digit PIN via `/enroll`.
- Applicants receive a reference token to inspect status via `/api/enrollment-requests/status`; accounts remain `PENDING` (`EnrollmentRequest`) until an Admin explicitly approves and converts them into an active `Student` + `StudentEnrollment` with auto-assigned roll number.

## 18. 48-Hour Homework System (`/student/homework`, `/admin/homework`)
- **Automated Daily & Triggered Generation**:
  - Daily Maths MCQ assignments (`DAILY_MATHS_MCQ`).
  - Automatic Maths homework routing for Maths-only fee-tier students.
  - Event-triggered homework whenever a student marks a syllabus topic `COMPLETED` or doubtful (`SYLLABUS_COMPLETED`).
  - Scheduled **9:00 PM IST Cron (`AUTO_9PM_SYLLABUS`)**: For any active student who received no manual teacher homework that day, generates syllabus-aligned or fallback mixed homework (3 MCQ + 2 subjective).
- **Admin Multi-Student Builder**: Admin chooses one or more target students or classes, sets separate MCQ + subjective counts, and optionally provides custom question prompts/instructions.
- **48-Hour Window & Hybrid Grading**: Every assignment expires automatically after 48 hours (`EXPIRED`). Students answer MCQs, type subjective answers, or upload handwritten photos for AI evaluation with per-question rubric feedback.
- **Home Page Priority**: Pending open exams appear first on student home; when no exam is active, pending homework cards surface prominently above other activities.

## 19. Curated Educational Shorts Feed & Content Studio (`/student/learn`, `/student`, `/admin/content-studio`)
- **Guided Onboarding**: First-time learners choose subjects (displaying `Computer` for Classes 6–8 and `Computer (Java)` for Classes 9–10, plus `Select All`) and probable upcoming ICSE exam chapters so home and Shorts feeds personalize immediately.
- **Infinite Vertical 9:16 Shorts & Mixed Home Feed**:
  - Seamless Instagram-style vertical scroll (`>50%` viewport intersection triggers autoplay; scrolling past pauses).
  - Compact persistent mute/unmute state across videos (`lib/video-mute-store.ts`), no distracting seek bar, and no external YouTube redirect chrome.
  - Cross-student comments and nested replies (`LearnContentComment`) visible across peers watching the same lesson.
  - Mixed English ICSE + Hindi/Hinglish study videos (`100+` vertical Shorts + home lessons seeded & ingested).
- **Inline Challenge Quizzes & AI Moderation**: Periodic post-video pop-up concept checks keep scrolling active and earn trophies; Admin Content Studio filters/approves ingested items (`totalScore >= 85` auto-publish option) and resolves student flags (`LearnContentReport`).

## 20. 100-Trophy Achievement System & BSC Leaderboard (`/student/leaderboard`, `/admin/leaderboard`)
- **100-Trophy Catalog (Collections A–J)**: Covers Onboarding/Exploration, Study Streaks/Discipline, Exam Mastery, Homework Responsibility, Subject Guilds, Practice Precision, AI Tutor/Socratic Depth, Shorts & Syllabus, Phoenix Comebacks, and Prestige Milestones across 5 tiers (`Bronze`, `Silver`, `Gold`, `Platinum`, `Crystal`).
- **Trophy Reveal & Vault**: Real-time unlock toast reveal banner; Showcase displays earned glowing trophies and greyed locked silhouettes with unlock criteria hints on tap.
- **Balance Score Card (BSC) Leaderboard**:
  - Ranks students using composite weighted BSC (`35%` Exam Avg + `20%` Homework Completion + `15%` Attendance + `15%` Practice Sessions + `15%` Active Study Time).
  - Students inspect overall school leader, class rankings, peer homework completion rates, individual class test scorecards (subject to privacy controls), and earned trophies.

## 21. Student Self-Check-In Attendance & Date-Wise Logs (`/student/attendance`, `/admin/attendance`)
- Students mark themselves `PRESENT` (`STUDENT_CHECKIN`) on active daily class sessions.
- Admins inspect complete date-wise attendance history (`/api/attendance/logs`) and override/correct any student's attendance record anytime.

## 22. Monthly Tuition Fees, UPI Wallet & PDF Receipts (`/student/fees`, `/admin/fees`)
- **Student Liquid-Glass Fee Wallet**: Monthly cycles due by the 30th (`ohola@axisb`), instant UPI QR display (`qrcode`), PhonePe / Google Pay intent triggers, UTR claim submission, and `"I have paid cash today"` claim mode with instant admin notification.
- **Admin Ledger & Reconciliation**: Sorting, filtering, fee config per student, `Verify` / `Reject` actions, permanent **Delete** button for rejected false entries, downloadable official **PDF Receipts** (`pdfkit` with Devanagari-safe typography), and automatic **Razorpay Webhook Reconciliation** (`FeeGatewayLink` decoupled from deletable claims).

## 23. Student Profile Photo, PIN Change & Approval Controls (`/student/profile`, `/admin/settings`)
- Students upload compressed profile photos (with playful fallback avatars/emoticons when unset), change their 4-digit PIN (verifying current PIN first), and submit name/phone/email updates.
- Admin Settings controls whether profile edits auto-approve immediately or queue in Admin Profile Requests (`/api/admin/profile-requests`).

## 24. Meta WhatsApp Cloud API, EmailGini & Outbound Audit Logs
- Automated WhatsApp (Meta Cloud API) & Email (EmailGini HTTP + Gmail SMTP) notifications dispatch fee reminders, homework deadlines + student login roll/PIN nudges, syllabus reminders, profile-photo reminders, attendance alerts, and monthly student performance digests (`OutboundNotice`).
- Tracks global WhatsApp kill switch and monthly `1,000`-message budget threshold warnings (`850`, `950`, `1000`), storing provider message IDs in admin logs without exposing message IDs to students.

## 25. Image Compression Pipeline & Protected Document Viewer (`/api/documents/[id]`)
- Handwritten student answer uploads and avatars are compressed server-side to **WebP/AVIF** via `sharp` and persisted in private **Vercel Blob** (or DB stream fallback).
- Authorized Admin/Student document preview endpoint enforces strict session authorization and offers multi-step right rotation + AI re-evaluation controls inside the centered grading drawer.

## 26. Institutional Intelligence & Teacher Interventions (`/admin/analytics`, `/admin/interventions`)
- Multi-dimensional cohort analytics across 6 mastery bands (`CRITICAL` to `ADVANCED`), score distribution histograms, hardest topics, subject trends, attendance-to-score correlation, fee collection metrics, and stateful student intervention workflows (`NEW` through `RESOLVED`).

## 27. Multi-Surface Visual Design Architecture (`Landing Stage`, `Quiet Luxury Student`, `Admin V3/V4`)
- **Public Stage (`/`)**: **Hero Drop** Champagne Gold (`#D9BC85`) preloader curtain + curved-bottom Obsidian stage above Champagne bottom strip, centered geometric `MINDORA` header mark, oversized outline-free `MindoraMorphLogo` cycling 16 transparent animated WebP loops (`public/brand/mindora/*.webp` + `mindora-weave-60fps.mp4`), `"Learning, Reimagined."` variable-font hero (`LiquidTypeController`), interactive 12-sheet textbook canvas with animated serpent head + 6 SVG foods (`FloatingPages`), real analytics cards, sticky WhatsApp FAB, and subtle `"Maintained by Saif"` footer credit.
- **Student Portal**: Quiet Luxury obsidian (`#161519`) / ivory (`#f5f3ee`) liquid-glass chrome with zone-aware Homework (champagne gold) & Exam (crimson) accents, single mobile dock (`Home`, `Homework`, `Shorts`, `Performance`, `Results` + menu drawer & `Cmd+K` search), and distraction-free test lock.
- **Admin Workspace V3/V4**: High-density Obsidian (`#101114`) & Champagne (`#d9bc85`) console with unified action hierarchy, compact scannable tables, mobile card conversions, and bottom filter sheets.

## 28. Native Mobile Distribution (`android-student`, `android-webapp`, `ios-student`)
- Android Kotlin/Compose client (`Mindora-Student.apk`), Android full-parity WebView client (`Mindora-WebApp.apk`), and SwiftUI + `WKWebView` iOS build (`ModernLearners.xcodeproj` / `build-ipa.sh` for sideload signing).
- Native device capabilities: Camera integration for direct syllabus & handwritten answer sheet capture, local reminder notifications for assigned syllabus study dates/times, Hero Drop welcome choreography matching web, and Android App Links for fast deep navigation.

## 29. Coding Agent Onboarding & Brand Constraints (`Mindora`)
Any coding or design agent working on this repository must preserve these non-negotiable platform invariants:
1. **Primary Brand Identity**: Platform name is **Mindora** (`Maintained by Saif` strictly as subtle footer/shoutout credit). Zero public UI prominence for old brand strings (`Modern Learners`, `Saif Classes`) — except legacy machine schema markers like `modern-learners-exam-v1` HTML format compatibility and `modern_learners_legend` SVG asset filename.
2. **Color & Surface Discipline**: Dark Obsidian (`#08080A` / `#101114` / `#161519`), Warm Porcelain (`#FAFAFA` / `#F5F3EE`), and Champagne Gold (`#D9BC85` / `#E2BA64`). **Never introduce blue/indigo/violet accents** across Web or Android.
3. **Hero Drop & Transparent Emblem Fidelity**: Any changes to `/` must keep `.lg-root` CSS isolation, progressive enhancement (no blank screen without JS), `60–120fps` compositor-only animations (no CSS `infinite` animations inside `landing.css`, no `transition-all`), and transparent `360x360` WebP/icon cutouts in both Dark and Light modes.
4. **Vitest Architectural Contracts**: Always run `npm run typecheck && npm test` before committing or deploying; `tests/design-system.test.ts`, `tests/landing-page.test.ts`, `tests/landing-visual-system.test.ts`, and `tests/navigation-manifest.test.ts` validate CSS scoping, routes, accessibility, and honest claims.