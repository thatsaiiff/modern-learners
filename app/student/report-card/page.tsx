import { redirect } from "next/navigation";
import Link from "next/link";
import { getStudentSession } from "@/lib/auth/session";
import { getStudentReportCardData } from "@/lib/services/report.service";
import { PrintableReportCard } from "@/components/report/printable-report-card";
import { ArrowLeft } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";

export default async function StudentReportCardPage() {
  const session = await getStudentSession();
  if (!session) {
    redirect("/auth/student-login");
  }

  let reportData = null;
  try {
    reportData = await getStudentReportCardData(session.studentId, undefined, {
      studentId: session.studentId,
      isAdmin: false,
    });
  } catch (err) {
    console.error("Failed to load report card:", err);
  }

  if (!reportData) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 bg-surface-raised rounded-panel border border-danger-border text-center space-y-4">
        <h3 className="font-bold text-body-md text-ink-900">Report Card Unavailable</h3>
        <p className="text-body-sm text-ink-500">
          Unable to generate academic report card at this time.
        </p>
        {/* One anchor, not a <button> inside an <a>: the nesting is invalid and
            produced two tab stops for one apparent control. */}
        <Link
          href="/student"
          className={buttonClasses({ variant: "outline", size: "sm" })}
        >
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print">
        <Link
          href="/student"
          className="inline-flex items-center text-body-sm font-semibold text-ink-500 hover:text-ink-900 transition mb-3"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back to Dashboard
        </Link>
      </div>

      <PrintableReportCard data={reportData} />
    </div>
  );
}
