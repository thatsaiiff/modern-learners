import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { WhatsAppStickyButton } from "@/components/ui/whatsapp-sticky";

export const metadata = {
  title: "Privacy Policy · Mindora",
  description: "How Mindora handles student, parent, and examination data.",
};

export default function PrivacyPolicyPage() {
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
          <ShieldCheck size={16} aria-hidden="true" />
          <span>Mindora · Privacy Policy</span>
        </div>

        <div>
          <h1 className="text-h1 font-extrabold text-ink-900">Privacy Policy</h1>
          <p className="mt-2 text-body-sm text-ink-500">
            Effective Date: December 2026 · Mindora
          </p>
        </div>

        <section className="space-y-2">
          <h2 className="text-title-sm font-bold text-ink-900">1. Information We Collect</h2>
          <p className="text-body-sm leading-relaxed text-ink-600">
            We collect only essential academic and enrollment information submitted by students, parents, or staff:
            student full name, class enrolled, roll number, guardian email and mobile number, profile photograph
            (optional), attendance logs, exam attempts, uploaded handwritten answer sheets, and tuition fee payment
            records.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-title-sm font-bold text-ink-900">2. How Information Is Used</h2>
          <p className="text-body-sm leading-relaxed text-ink-600">
            Student records are used solely to conduct official class assessments, homework and syllabus tracking,
            daily attendance logs, fee receipts, and parent/student academic notifications via email or WhatsApp when
            explicitly opted in. We never sell or rent student data to third parties or advertisers.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-title-sm font-bold text-ink-900">3. Uploaded Documents &amp; Media</h2>
          <p className="text-body-sm leading-relaxed text-ink-600">
            Handwritten answer photographs and profile images are stored securely with authenticated access checks so
            only the student and authorized Mindora faculty can view them. Subjective AI assistance evaluates
            written answers only when triggered by staff, and final official marks are always confirmed by a teacher.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-title-sm font-bold text-ink-900">4. Data Corrections &amp; Contact</h2>
          <p className="text-body-sm leading-relaxed text-ink-600">
            Parents or students may request corrections or removal of profile details at any time by contacting the administrator
            directly through our WhatsApp support icon in the bottom-right corner or in person at class.
          </p>
        </section>

        <div className="pt-4 border-t border-ink-200 flex flex-wrap items-center justify-between gap-3 text-body-sm">
          <Link href="/policies" className="font-semibold underline underline-offset-4 text-ink-900">
            View Terms &amp; Platform Policies →
          </Link>
          <Link href="/enroll" className={buttonClasses({ variant: "primary", size: "sm" })}>
            Apply for Enrollment
          </Link>
        </div>
      </article>

      <WhatsAppStickyButton />
    </main>
  );
}
