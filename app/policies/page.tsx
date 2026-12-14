import Link from "next/link";
import { ArrowLeft, ScrollText } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { WhatsAppStickyButton } from "@/components/ui/whatsapp-sticky";

export const metadata = {
  title: "Terms & Platform Policies · Mindora",
  description: "Academic, examination, attendance, and fee policies for Mindora students.",
};

export default function PlatformPoliciesPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:py-12">
      <header className="mb-6 flex items-center justify-between gap-3">
        <Link href="/" className={buttonClasses({ variant: "outline", size: "sm" })}>
          <ArrowLeft size={16} /> Home
        </Link>
        <ThemeToggle compact />
      </header>

      <article className="ml-glass-card rounded-card p-6 sm:p-10 shadow-elevated space-y-6">
        <div className="flex items-center gap-2.5 text-ink-500 text-xs font-bold uppercase tracking-widest">
          <ScrollText size={16} aria-hidden="true" />
          <span>Mindora · Terms &amp; Policies</span>
        </div>

        <div>
          <h1 className="text-h1 font-extrabold text-ink-900">Terms &amp; Platform Policies</h1>
          <p className="mt-2 text-body-sm text-ink-500">
            Academic Integrity, Assessment Rules &amp; Tuition Guidelines · Mindora
          </p>
        </div>

        <section className="space-y-2">
          <h2 className="text-title-sm font-bold text-ink-900">1. Enrollment &amp; Student PIN Access</h2>
          <p className="text-body-sm leading-relaxed text-ink-600">
            Enrollment requests remain pending until verified and approved by the administrator. Once approved, students receive
            a unique Roll Number and use their private 4-digit PIN to sign in. Credentials must not be shared with
            other students.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-title-sm font-bold text-ink-900">2. Official Exams &amp; Timers</h2>
          <p className="text-body-sm leading-relaxed text-ink-600">
            Official exams follow server-verified deadlines and save student answers progressively. While subjective
            written responses remain under teacher review, scores stay provisional and publish officially only after
            faculty approval. Students may submit formal mark appeals on any official result.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-title-sm font-bold text-ink-900">3. Homework, Syllabus &amp; Attendance</h2>
          <p className="text-body-sm leading-relaxed text-ink-600">
            Daily homework tasks carry a 48-hour completion window unless modified by staff. Students can log daily
            self-attendance on class days; all check-ins remain date-stamped in the teacher audit log and may be
            corrected by staff where required.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-title-sm font-bold text-ink-900">4. Tuition Fees &amp; Receipts</h2>
          <p className="text-body-sm leading-relaxed text-ink-600">
            Monthly tuition fees are scheduled by the 30th of each month. Payments made via UPI or cash recorded on the
            portal generate an official digital receipt upon teacher verification or gateway confirmation.
          </p>
        </section>

        <div className="pt-4 border-t border-ink-200 flex flex-wrap items-center justify-between gap-3 text-body-sm">
          <Link href="/privacy" className="font-semibold underline underline-offset-4 text-ink-900">
            ← Read Privacy Policy
          </Link>
          <Link href="/auth/student-login" className={buttonClasses({ variant: "primary", size: "sm" })}>
            Student Sign In
          </Link>
        </div>
      </article>

      <WhatsAppStickyButton />
    </main>
  );
}
