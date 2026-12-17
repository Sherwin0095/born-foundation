import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createHoliday,
  createStaffAssignment,
  createStaffUser,
  deleteHoliday,
  getAttendanceSettings,
  listExternalDeviceTokens,
  listGroups,
  listHolidays,
  listProgrammes,
  listStaffAssignments,
  listStaffUsers,
  removeStaffAssignment,
  updateAttendanceSettings,
  updateStaffUser,
} from "@/lib/care/server/admin-repo";
import { requireCareApiSession } from "@/lib/care/server/auth";
import { hasCarePermission } from "@/lib/care/rbac";
import { isSameOriginOrLocal } from "@/lib/care/security";
import { isValidIsoDate } from "@/lib/care/timezone";

const updateRulesSchema = z.object({
  kind: z.literal("rules"),
  present_counts_as_attended: z.boolean().optional(),
  late_counts_as_attended: z.boolean().optional(),
  late_weight_percent: z.number().int().min(0).max(100).optional(),
  authorised_leave_mode: z.enum(["exclude_from_denominator", "count_as_absent", "count_as_neutral"]).optional(),
  excused_mode: z.enum(["exclude_from_denominator", "count_as_neutral"]).optional(),
  not_applicable_excluded: z.boolean().optional(),
  unmarked_excluded_before_finalise: z.boolean().optional(),
  default_late_threshold_minutes: z.number().int().min(0).max(180).optional(),
  allow_real_beneficiary_entry: z.boolean().optional(),
  reason: z.string().trim().max(300).optional(),
});

const createHolidaySchema = z.object({
  kind: z.literal("holiday"),
  holiday_date: z.string().min(10),
  title: z.string().trim().min(2).max(120),
  holiday_type: z.enum(["public_holiday", "organisation_holiday", "centre_closure", "non_working_day"]),
  programme_id: z.string().optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
});

const createUserSchema = z.object({
  kind: z.literal("create_user"),
  email: z.string().trim().email(),
  full_name: z.string().trim().min(2).max(120),
  role: z.enum(["super_admin", "management", "programme_coordinator", "attendance_staff", "auditor"]),
  phone: z.string().trim().max(30).optional().nullable(),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

const updateUserSchema = z.object({
  kind: z.literal("update_user"),
  user_id: z.string().min(1),
  full_name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(["super_admin", "management", "programme_coordinator", "attendance_staff", "auditor"]).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  is_active: z.boolean().optional(),
  password: z.string().min(8).optional(),
});

const assignSchema = z.object({
  kind: z.literal("assign_staff"),
  user_id: z.string().min(1),
  programme_id: z.string().min(1),
  group_id: z.string().optional().nullable(),
  assignment_role: z.string().trim().max(40).optional(),
});

export async function GET() {
  const gate = await requireCareApiSession();
  if (gate.errorResponse) return gate.errorResponse;

  const canManageUsers = hasCarePermission(gate.user.role, "manage_users");
  const [settings, holidays, programmes, groups, users, assignments, deviceTokens] = await Promise.all([
    getAttendanceSettings(),
    listHolidays(),
    listProgrammes(true),
    listGroups(undefined, true),
    canManageUsers ? listStaffUsers() : Promise.resolve([]),
    canManageUsers ? listStaffAssignments() : Promise.resolve([]),
    canManageUsers ? listExternalDeviceTokens() : Promise.resolve([]),
  ]);

  return NextResponse.json({
    settings,
    holidays,
    programmes,
    groups,
    users,
    assignments,
    deviceTokens,
  });
}

export async function POST(request: Request) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  try {
    const body = await request.json();

    if (body?.kind === "holiday") {
      const gate = await requireCareApiSession("manage_holidays");
      if (gate.errorResponse) return gate.errorResponse;
      const parsed = createHolidaySchema.safeParse(body);
      if (!parsed.success || !isValidIsoDate(parsed.data.holiday_date)) {
        return NextResponse.json({ error: "Valid holiday date (YYYY-MM-DD) and title required." }, { status: 400 });
      }
      const holiday = await createHoliday(gate.user, parsed.data);
      return NextResponse.json({ holiday }, { status: 201 });
    }

    if (body?.kind === "create_user") {
      const gate = await requireCareApiSession("manage_users");
      if (gate.errorResponse) return gate.errorResponse;
      const parsed = createUserSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid staff user." }, { status: 400 });
      }
      const user = await createStaffUser(gate.user, parsed.data);
      return NextResponse.json({ user }, { status: 201 });
    }

    if (body?.kind === "assign_staff") {
      const gate = await requireCareApiSession("manage_assignments");
      if (gate.errorResponse) return gate.errorResponse;
      const parsed = assignSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "Select a staff member and programme." }, { status: 400 });
      }
      const assignment = await createStaffAssignment(gate.user, parsed.data);
      return NextResponse.json({ assignment }, { status: 201 });
    }

    return NextResponse.json({ error: "Unsupported settings operation." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save setting." },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  try {
    const body = await request.json();

    if (body?.kind === "rules") {
      const gate = await requireCareApiSession("manage_settings");
      if (gate.errorResponse) return gate.errorResponse;
      const parsed = updateRulesSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "Invalid attendance rules." }, { status: 400 });
      }
      const { kind: _k, reason, ...patch } = parsed.data;
      void _k;
      const settings = await updateAttendanceSettings(gate.user, patch, reason);
      return NextResponse.json({ settings });
    }

    if (body?.kind === "update_user") {
      const gate = await requireCareApiSession("manage_users");
      if (gate.errorResponse) return gate.errorResponse;
      const parsed = updateUserSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "Invalid user update." }, { status: 400 });
      }
      const { user_id, kind: _k, ...patch } = parsed.data;
      void _k;
      const user = await updateStaffUser(gate.user, user_id, patch);
      return NextResponse.json({ user });
    }

    return NextResponse.json({ error: "Unsupported settings patch." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update settings." },
      { status: 400 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const id = url.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID required." }, { status: 400 });

  if (kind === "holiday") {
    const gate = await requireCareApiSession("manage_holidays");
    if (gate.errorResponse) return gate.errorResponse;
    await deleteHoliday(gate.user, id);
    return NextResponse.json({ deleted: true });
  }

  if (kind === "assignment") {
    const gate = await requireCareApiSession("manage_assignments");
    if (gate.errorResponse) return gate.errorResponse;
    await removeStaffAssignment(gate.user, id);
    return NextResponse.json({ deleted: true });
  }

  return NextResponse.json({ error: "Unsupported delete target." }, { status: 400 });
}
