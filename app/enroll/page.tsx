import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { buttonClasses } from "@/components/ui/button";
import { EnrollmentForm } from "@/components/auth/enrollment-form";
import { WhatsAppStickyButton } from "@/components/ui/whatsapp-sticky";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const metadata = { title: "Student enrollment · Mindora" };

export default async function EnrollmentPage({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const [{ request }, classes] = await Promise.all([
    searchParams,
    prisma.class.findMany({ where: { isActive: true }, orderBy: { classNumber: "asc" }, select: { classNumber: true, name: true } }),
  ]);
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6 sm:py-12">
      <header className="mb-5 flex items-center justify-between gap-3">
        <Link href="/" className={buttonClasses({ variant: "outline", size: "sm" })}><ArrowLeft size={16} /> Home</Link>
        <ThemeToggle compact />
      </header>
      <EnrollmentForm classes={classes} reference={request || ""} />
      <p className="mt-5 text-center text-body-sm text-ink-500">
        By applying, you agree to our{" "}
        <Link href="/privacy" className="font-semibold underline underline-offset-4 hover:text-ink-900">
          Privacy Policy
        </Link>{" "}
        and{" "}
        <Link href="/policies" className="font-semibold underline underline-offset-4 hover:text-ink-900">
          Terms &amp; Policies
        </Link>
        .
      </p>
      <WhatsAppStickyButton />
    </main>
  );
}
