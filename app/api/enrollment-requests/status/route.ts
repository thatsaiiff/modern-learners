import { NextResponse } from "next/server";
import { ApplicationError, enrollmentStatus, statusInput } from "@/lib/services/enrollment-request.service";

export async function POST(request: Request) {
  const input = statusInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Enter your application reference and four-digit PIN." }, { status: 400 });
  try {
    return NextResponse.json(await enrollmentStatus(input.data.id, input.data.pin), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ApplicationError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Unable to check your application. Please try again." }, { status: 503 });
  }
}
