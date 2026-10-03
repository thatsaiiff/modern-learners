import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import {
  listAdminPracticePapers,
  getAdminPracticeLibrarySummary,
} from "@/lib/services/admin-practice.service";
import { AdminPracticeLibrary } from "@/components/admin/admin-practice-library";
import type { PracticeVisibility, PaperStatus } from "@prisma/client";

/**
 * P2c — Admin Practice Library.
 *
 * Server component. Authorization is enforced here at the layout/page boundary as
 * well as inside the API: `getAdminSession` accepts only ADMIN and TEACHER
 * sessions, so a student cannot render this tree at all, let alone the answer keys
 * the detail view exposes.
 *
 * Data is read on the server and handed to a client component for filtering, so
 * the page renders without a client round-trip while search/filter stay instant.
 */
export default async function AdminPracticePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await getAdminSession();
  if (!admin) {
    redirect("/auth/admin-login");
  }

  const params = await searchParams;

  const first = (v: string | string[] | undefined) =>
    Array.isArray(v) ? (v[0] ?? null) : (v ?? null);

  const search = first(params.q);
  const visibility = first(params.visibility) as PracticeVisibility | null;
  const status = first(params.status) as PaperStatus | null;

  const [listing, summary] = await Promise.all([
    listAdminPracticePapers({ search, visibility, status, limit: 200 }),
    getAdminPracticeLibrarySummary(),
  ]);

  // `createdAt` is a Date on the server and must cross the client boundary as a
  // string. Being explicit keeps the prop contract honest rather than relying on
  // Next's serialisation.
  const rows = listing.papers.map((p) => ({
    ...p,
    createdAt: p.createdAt.toISOString(),
  }));

  return (
    <AdminPracticeLibrary
      papers={rows}
      totalMatching={listing.total}
      summary={summary}
      initialFilters={{ search, visibility, status }}
    />
  );
}