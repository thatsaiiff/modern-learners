import React from "react";
import { AdminSyllabusView } from "@/components/admin/admin-syllabus-view";

export default async function AdminSyllabusPage({
  searchParams,
}: {
  searchParams: Promise<{ studentId?: string }>;
}) {
  const params = await searchParams;
  return <AdminSyllabusView initialStudentId={params.studentId ?? null} />;
}
