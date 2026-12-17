import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCareApiSession } from "@/lib/care/server/auth";
import {
  archiveOrRestoreParticipant,
  getParticipantById,
  updateParticipant,
} from "@/lib/care/server/participants-repo";
import { isSameOriginOrLocal } from "@/lib/care/security";
import { getTodayKolkataDate, isValidIsoDate } from "@/lib/care/timezone";

const patchSchema = z.object({
  action: z.enum(["update", "archive", "restore"]).default("update"),
  full_name: z.string().trim().min(2).max(120).optional(),
  date_of_birth: z.string().optional().nullable(),
  gender: z.string().trim().max(40).optional().nullable(),
  joining_date: z.string().optional(),
  enrolment_status: z.enum(["active", "inactive", "completed", "suspended", "archived"]).optional(),
  primary_programme_id: z.string().optional(),
  primary_group_id: z.string().optional().nullable(),
  restricted_notes: z.string().trim().max(1000).optional().nullable(),
  guardian_contact_ref: z.string().trim().max(200).optional().nullable(),
  reason: z.string().trim().max(300).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireCareApiSession("view_beneficiaries");
  if (gate.errorResponse) return gate.errorResponse;

  const { id } = await context.params;
  const participant = await getParticipantById(gate.user, id);
  if (!participant) {
    return NextResponse.json({ error: "Participant not found or outside assigned scope." }, { status: 404 });
  }
  return NextResponse.json({ participant });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  const { id } = await context.params;
  try {
    const body = await request.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid update payload." }, { status: 400 });
    }

    if (parsed.data.action === "archive" || parsed.data.action === "restore") {
      const gate = await requireCareApiSession("archive_beneficiaries");
      if (gate.errorResponse) return gate.errorResponse;
      const reason = parsed.data.reason?.trim() || (parsed.data.action === "archive" ? "Archived by staff" : "Restored by staff");
      const participant = await archiveOrRestoreParticipant(gate.user, id, parsed.data.action, reason);
      return NextResponse.json({ participant });
    }

    const gate = await requireCareApiSession("manage_beneficiaries");
    if (gate.errorResponse) return gate.errorResponse;

    const today = getTodayKolkataDate();
    if (parsed.data.date_of_birth && (!isValidIsoDate(parsed.data.date_of_birth) || parsed.data.date_of_birth > today)) {
      return NextResponse.json({ error: "Invalid date of birth." }, { status: 400 });
    }
    if (parsed.data.joining_date && !isValidIsoDate(parsed.data.joining_date)) {
      return NextResponse.json({ error: "Invalid joining date." }, { status: 400 });
    }

    const participant = await updateParticipant(gate.user, id, {
      full_name: parsed.data.full_name,
      date_of_birth: parsed.data.date_of_birth,
      gender: parsed.data.gender,
      joining_date: parsed.data.joining_date,
      enrolment_status: parsed.data.enrolment_status,
      primary_programme_id: parsed.data.primary_programme_id,
      primary_group_id: parsed.data.primary_group_id,
      restricted_notes: parsed.data.restricted_notes,
      guardian_contact_ref: parsed.data.guardian_contact_ref,
    });
    return NextResponse.json({ participant });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unable to update participant." },
      { status: 400 }
    );
  }
}
