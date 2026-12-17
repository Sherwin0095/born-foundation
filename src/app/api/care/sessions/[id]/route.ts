import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCareApiSession } from "@/lib/care/server/auth";
import {
  getSessionDetail,
  saveAttendanceBatch,
  transitionSessionWorkflow,
} from "@/lib/care/server/attendance-repo";
import { isSameOriginOrLocal } from "@/lib/care/security";
import { isValidTimeHHMM } from "@/lib/care/timezone";

const saveBatchSchema = z.object({
  expectedVersion: z.number().int().optional(),
  entries: z
    .array(
      z.object({
        participant_id: z.string().min(1),
        status: z.enum([
          "unmarked",
          "present",
          "absent",
          "late",
          "authorised_leave",
          "excused",
          "not_applicable",
        ]),
        check_in_time: z.string().optional().nullable(),
        check_out_time: z.string().optional().nullable(),
        reason: z.string().trim().max(300).optional().nullable(),
        recording_method: z
          .enum(["manual", "bulk", "qr_ready_interface", "rfid_ready_interface", "external_api"])
          .optional(),
      })
    )
    .min(1),
});

const workflowSchema = z.object({
  targetStatus: z.enum(["draft", "open", "submitted", "reviewed", "finalised"]),
  reason: z.string().trim().max(400).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireCareApiSession("view_sessions");
  if (gate.errorResponse) return gate.errorResponse;

  const { id } = await context.params;
  const detail = await getSessionDetail(gate.user, id);
  if (!detail) {
    return NextResponse.json({ error: "Session not found or outside assigned scope." }, { status: 404 });
  }
  return NextResponse.json(detail);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const gate = await requireCareApiSession("mark_attendance");
  if (gate.errorResponse) return gate.errorResponse;

  const { id } = await context.params;
  try {
    const body = await request.json();
    const parsed = saveBatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid attendance batch." },
        { status: 400 }
      );
    }

    for (const item of parsed.data.entries) {
      if (item.check_in_time && !isValidTimeHHMM(item.check_in_time)) {
        return NextResponse.json({ error: "Check-in time must be HH:MM." }, { status: 400 });
      }
      if (item.check_out_time && !isValidTimeHHMM(item.check_out_time)) {
        return NextResponse.json({ error: "Check-out time must be HH:MM." }, { status: 400 });
      }
    }

    const result = await saveAttendanceBatch(
      gate.user,
      id,
      parsed.data.entries,
      parsed.data.expectedVersion
    );
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to save attendance.";
    return NextResponse.json(
      { error: msg },
      { status: msg.startsWith("CONFLICT:") ? 409 : msg.startsWith("Access denied") ? 403 : 400 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const gate = await requireCareApiSession("view_sessions");
  if (gate.errorResponse) return gate.errorResponse;

  const { id } = await context.params;
  try {
    const body = await request.json();
    const parsed = workflowSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid workflow transition." }, { status: 400 });
    }
    const session = await transitionSessionWorkflow(
      gate.user,
      id,
      parsed.data.targetStatus,
      parsed.data.reason
    );
    return NextResponse.json({ session });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update session status.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("cannot transition") || msg.includes("Access denied") ? 403 : 400 }
    );
  }
}
