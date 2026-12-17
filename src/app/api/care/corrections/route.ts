import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCareApiSession } from "@/lib/care/server/auth";
import {
  createOrApplyCorrection,
  listCorrections,
} from "@/lib/care/server/attendance-repo";
import { isSameOriginOrLocal } from "@/lib/care/security";
import { isValidTimeHHMM } from "@/lib/care/timezone";
import type { AttendanceCorrection } from "@/lib/care/types";

const schema = z.object({
  session_id: z.string().min(1),
  participant_id: z.string().min(1),
  new_status: z.enum([
    "unmarked",
    "present",
    "absent",
    "late",
    "authorised_leave",
    "excused",
    "not_applicable",
  ]),
  new_check_in: z.string().optional().nullable(),
  new_check_out: z.string().optional().nullable(),
  reason: z.string().trim().min(5, "Provide a clear reason (at least 5 characters).").max(400),
});

export async function GET(request: Request) {
  const gate = await requireCareApiSession("view_sessions");
  if (gate.errorResponse) return gate.errorResponse;

  const url = new URL(request.url);
  const sessionId = url.searchParams.get("sessionId") || undefined;
  const status = (url.searchParams.get("status") || undefined) as AttendanceCorrection["correction_status"] | undefined;

  const corrections = await listCorrections(gate.user, { sessionId, status });
  return NextResponse.json({ corrections });
}

export async function POST(request: Request) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const gate = await requireCareApiSession("request_correction");
  if (gate.errorResponse) return gate.errorResponse;

  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid correction request." },
        { status: 400 }
      );
    }

    if (parsed.data.new_check_in && !isValidTimeHHMM(parsed.data.new_check_in)) {
      return NextResponse.json({ error: "Check-in time must be HH:MM." }, { status: 400 });
    }
    if (parsed.data.new_check_out && !isValidTimeHHMM(parsed.data.new_check_out)) {
      return NextResponse.json({ error: "Check-out time must be HH:MM." }, { status: 400 });
    }

    const correction = await createOrApplyCorrection(gate.user, parsed.data);
    return NextResponse.json({ correction }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to record correction.";
    return NextResponse.json({ error: msg }, { status: msg.includes("Access denied") ? 403 : 400 });
  }
}
