import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createGroup,
  createProgramme,
  listGroups,
  listProgrammes,
  updateProgramme,
} from "@/lib/care/server/admin-repo";
import { getAssignedScopesForUser, requireCareApiSession } from "@/lib/care/server/auth";
import { isSameOriginOrLocal } from "@/lib/care/security";
import { isValidTimeHHMM } from "@/lib/care/timezone";

const createProgrammeSchema = z.object({
  kind: z.literal("programme"),
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60),
  description: z.string().trim().max(500).optional().nullable(),
  participant_category: z.enum(["beneficiary", "women_participant", "staff", "volunteer"]),
  requires_check_in_out: z.boolean().default(false),
  default_start_time: z.string().optional().nullable(),
  default_end_time: z.string().optional().nullable(),
  grace_period_minutes: z.number().int().min(0).max(180).default(15),
});

const createGroupSchema = z.object({
  kind: z.literal("group"),
  programme_id: z.string().min(1),
  code: z.string().trim().min(2).max(24),
  name: z.string().trim().min(2).max(120),
  schedule_note: z.string().trim().max(240).optional().nullable(),
  coordinator_user_id: z.string().optional().nullable(),
});

const updateProgrammeSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(120).optional(),
  category: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  requires_check_in_out: z.boolean().optional(),
  default_start_time: z.string().optional().nullable(),
  default_end_time: z.string().optional().nullable(),
  grace_period_minutes: z.number().int().min(0).max(180).optional(),
  is_active: z.boolean().optional(),
});

export async function GET(request: Request) {
  const gate = await requireCareApiSession();
  if (gate.errorResponse) return gate.errorResponse;

  const url = new URL(request.url);
  const includeInactive = url.searchParams.get("includeInactive") === "true";

  const [programmes, groups, scopes] = await Promise.all([
    listProgrammes(includeInactive),
    listGroups(undefined, includeInactive),
    getAssignedScopesForUser(gate.user),
  ]);

  const scopedProgrammes = scopes.unrestricted
    ? programmes
    : programmes.filter((p) => scopes.groupIdsByProgramme.has(p.id));
  const scopedGroups = scopes.unrestricted
    ? groups
    : groups.filter((g) => {
        if (!scopes.groupIdsByProgramme.has(g.programme_id)) return false;
        const allowed = scopes.groupIdsByProgramme.get(g.programme_id);
        return allowed === null || Boolean(allowed?.has(g.id));
      });

  return NextResponse.json({ programmes: scopedProgrammes, groups: scopedGroups });
}

export async function POST(request: Request) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  try {
    const body = await request.json();
    if (body?.kind === "group") {
      const gate = await requireCareApiSession("manage_groups");
      if (gate.errorResponse) return gate.errorResponse;
      const parsed = createGroupSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid group data." }, { status: 400 });
      }
      const created = await createGroup(gate.user, parsed.data);
      return NextResponse.json({ group: created }, { status: 201 });
    }

    const gate = await requireCareApiSession("manage_programmes");
    if (gate.errorResponse) return gate.errorResponse;
    const parsed = createProgrammeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid programme data." }, { status: 400 });
    }
    if (parsed.data.default_start_time && !isValidTimeHHMM(parsed.data.default_start_time)) {
      return NextResponse.json({ error: "Start time must be HH:MM (24-hour)." }, { status: 400 });
    }
    if (parsed.data.default_end_time && !isValidTimeHHMM(parsed.data.default_end_time)) {
      return NextResponse.json({ error: "End time must be HH:MM (24-hour)." }, { status: 400 });
    }
    const created = await createProgramme(gate.user, parsed.data);
    return NextResponse.json({ programme: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unable to save programme configuration." },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const gate = await requireCareApiSession("manage_programmes");
  if (gate.errorResponse) return gate.errorResponse;

  try {
    const body = await request.json();
    const parsed = updateProgrammeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid programme update." }, { status: 400 });
    }
    const { id, ...patch } = parsed.data;
    const updated = await updateProgramme(gate.user, id, patch);
    return NextResponse.json({ programme: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unable to update programme." },
      { status: 400 }
    );
  }
}
