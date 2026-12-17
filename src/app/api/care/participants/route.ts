import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCareApiSession } from "@/lib/care/server/auth";
import {
  createParticipant,
  listParticipants,
} from "@/lib/care/server/participants-repo";
import { isSameOriginOrLocal } from "@/lib/care/security";
import { getTodayKolkataDate, isValidIsoDate } from "@/lib/care/timezone";
import type { EnrolmentStatus, ParticipantType } from "@/lib/care/types";

const createSchema = z.object({
  participant_type: z.enum(["beneficiary", "women_participant", "staff", "volunteer"]),
  full_name: z.string().trim().min(2, "Full name must be at least 2 characters.").max(120),
  date_of_birth: z.string().optional().nullable(),
  gender: z.string().trim().max(40).optional().nullable(),
  joining_date: z.string().min(10),
  primary_programme_id: z.string().min(1),
  primary_group_id: z.string().optional().nullable(),
  restricted_notes: z.string().trim().max(1000).optional().nullable(),
  guardian_contact_ref: z.string().trim().max(200).optional().nullable(),
  is_synthetic: z.boolean().optional(),
  confirm_duplicate: z.boolean().optional(),
});

export async function GET(request: Request) {
  const gate = await requireCareApiSession("view_beneficiaries");
  if (gate.errorResponse) return gate.errorResponse;

  const url = new URL(request.url);
  const typeParam = url.searchParams.get("type") as ParticipantType | null;
  const programmeId = url.searchParams.get("programmeId") || undefined;
  const groupId = url.searchParams.get("groupId") || undefined;
  const status = (url.searchParams.get("status") || "active") as EnrolmentStatus | "all";
  const search = url.searchParams.get("search") || undefined;

  const participants = await listParticipants(gate.user, {
    participant_type: typeParam || undefined,
    programme_id: programmeId,
    group_id: groupId,
    status,
    search,
  });

  return NextResponse.json({ participants });
}

export async function POST(request: Request) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const gate = await requireCareApiSession("manage_beneficiaries");
  if (gate.errorResponse) return gate.errorResponse;

  try {
    const body = await request.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid participant data." },
        { status: 400 }
      );
    }

    const today = getTodayKolkataDate();
    if (!isValidIsoDate(parsed.data.joining_date)) {
      return NextResponse.json({ error: "Joining date must be YYYY-MM-DD." }, { status: 400 });
    }
    if (parsed.data.date_of_birth) {
      if (!isValidIsoDate(parsed.data.date_of_birth) || parsed.data.date_of_birth > today) {
        return NextResponse.json({ error: "Date of birth must be a valid past date (YYYY-MM-DD)." }, { status: 400 });
      }
    }

    const result = await createParticipant(gate.user, parsed.data);
    if (result.blockedBySafeguarding) {
      return NextResponse.json(
        {
          error:
            "Real beneficiary entry is blocked until production security and organisational privacy sign-off is enabled in Settings. Mark synthetic records explicitly during testing.",
          code: "SAFEGUARDING_SYNTHETIC_ONLY",
        },
        { status: 403 }
      );
    }
    if (result.duplicateMatches && result.duplicateMatches.length > 0) {
      return NextResponse.json(
        {
          error: "Possible duplicate record found. Review existing records or confirm duplicate creation.",
          code: "DUPLICATE_DETECTED",
          duplicates: result.duplicateMatches,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ participant: result.participant }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unable to register participant." },
      { status: 400 }
    );
  }
}
