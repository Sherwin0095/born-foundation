import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCareApiSession } from "@/lib/care/server/auth";
import {
  createAttendanceSession,
  listSessions,
} from "@/lib/care/server/attendance-repo";
import { isSameOriginOrLocal } from "@/lib/care/security";
import { isValidIsoDate, isValidTimeHHMM } from "@/lib/care/timezone";
import type { ParticipantType, SessionStatus } from "@/lib/care/types";

const createSessionSchema = z.object({
  title: z.string().trim().min(2, "Session title is required.").max(140),
  session_type: z.enum([
    "daily_attendance",
    "morning_session",
    "afternoon_session",
    "educational_programme",
    "workshop",
    "community_activity",
    "special_event",
    "other",
  ]),
  programme_id: z.string().min(1),
  group_id: z.string().optional().nullable(),
  session_date: z.string().min(10),
  scheduled_start_time: z.string().optional().nullable(),
  scheduled_end_time: z.string().optional().nullable(),
  requires_time_tracking: z.boolean().optional(),
  status: z.enum(["draft", "open"]).optional(),
  event_reference_id: z.string().trim().max(100).optional().nullable(),
  event_title: z.string().trim().max(140).optional().nullable(),
  expected_count: z.number().int().min(0).max(5000).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function GET(request: Request) {
  const gate = await requireCareApiSession("view_sessions");
  if (gate.errorResponse) return gate.errorResponse;

  const url = new URL(request.url);
  const date = url.searchParams.get("date") || undefined;
  const fromDate = url.searchParams.get("fromDate") || undefined;
  const toDate = url.searchParams.get("toDate") || undefined;
  const programmeId = url.searchParams.get("programmeId") || undefined;
  const groupId = url.searchParams.get("groupId") || undefined;
  const category = (url.searchParams.get("category") || undefined) as ParticipantType | undefined;
  const status = (url.searchParams.get("status") || undefined) as SessionStatus | undefined;

  const sessions = await listSessions(gate.user, {
    date,
    fromDate,
    toDate,
    programmeId,
    groupId,
    participantCategory: category,
    status,
  });

  return NextResponse.json({ sessions });
}

export async function POST(request: Request) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const gate = await requireCareApiSession("create_sessions");
  if (gate.errorResponse) return gate.errorResponse;

  try {
    const body = await request.json();
    const parsed = createSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid session details." },
        { status: 400 }
      );
    }

    if (!isValidIsoDate(parsed.data.session_date)) {
      return NextResponse.json({ error: "Session date must be YYYY-MM-DD." }, { status: 400 });
    }
    if (parsed.data.scheduled_start_time && !isValidTimeHHMM(parsed.data.scheduled_start_time)) {
      return NextResponse.json({ error: "Scheduled start time must be HH:MM." }, { status: 400 });
    }
    if (parsed.data.scheduled_end_time && !isValidTimeHHMM(parsed.data.scheduled_end_time)) {
      return NextResponse.json({ error: "Scheduled end time must be HH:MM." }, { status: 400 });
    }

    const session = await createAttendanceSession(gate.user, parsed.data);
    return NextResponse.json({ session }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to create session.";
    return NextResponse.json({ error: msg }, { status: msg.includes("already exists") ? 409 : 400 });
  }
}
