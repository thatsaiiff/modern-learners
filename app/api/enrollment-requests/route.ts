import { NextResponse } from "next/server";
import { ApplicationError, enrollmentInput, submitEnrollment } from "@/lib/services/enrollment-request.service";

export async function POST(request: Request) {
  const input = enrollmentInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: input.error.issues[0].message }, { status: 400 });
  try {
    const id = await submitEnrollment(input.data);
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    if (error instanceof ApplicationError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Unable to submit your application. Please try again." }, { status: 503 });
  }
}
