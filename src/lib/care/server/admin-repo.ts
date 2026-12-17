// ============================================================
// BORN CARE — ADMIN, PROGRAMME, GROUP, HOLIDAY & SETTINGS REPO
// ============================================================

import crypto from "node:crypto";
import { DEFAULT_ATTENDANCE_SETTINGS } from "../calculations";
import { resolveCareDriver } from "../supabase/config";
import { createCareSupabaseServiceClient } from "../supabase/server";
import { recordCareAuditEvent } from "./audit";
import { getCareSqliteDb, hashCarePassword } from "./sqlite-db";
import type {
  AttendanceSettings,
  CareGroup,
  CareHoliday,
  CareProgramme,
  CareRole,
  CareStaffUser,
  ExternalDeviceToken,
  ParticipantType,
  StaffAssignment,
} from "../types";

function toProgramme(r: Record<string, unknown>): CareProgramme {
  return {
    id: String(r.id),
    code: String(r.code),
    name: String(r.name),
    category: String(r.category),
    description: r.description ? String(r.description) : null,
    participant_category: r.participant_category as ParticipantType,
    requires_check_in_out: Boolean(r.requires_check_in_out),
    default_start_time: r.default_start_time ? String(r.default_start_time) : null,
    default_end_time: r.default_end_time ? String(r.default_end_time) : null,
    grace_period_minutes: Number(r.grace_period_minutes ?? 15),
    is_active: Boolean(r.is_active),
    created_by: r.created_by ? String(r.created_by) : null,
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
    archived_at: r.archived_at ? String(r.archived_at) : null,
  };
}

function toGroup(r: Record<string, unknown>): CareGroup {
  return {
    id: String(r.id),
    programme_id: String(r.programme_id),
    code: String(r.code),
    name: String(r.name),
    schedule_note: r.schedule_note ? String(r.schedule_note) : null,
    coordinator_user_id: r.coordinator_user_id ? String(r.coordinator_user_id) : null,
    is_active: Boolean(r.is_active),
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
    archived_at: r.archived_at ? String(r.archived_at) : null,
  };
}

function toHoliday(r: Record<string, unknown>): CareHoliday {
  return {
    id: String(r.id),
    holiday_date: String(r.holiday_date).slice(0, 10),
    title: String(r.title),
    holiday_type: r.holiday_type as CareHoliday["holiday_type"],
    programme_id: r.programme_id ? String(r.programme_id) : null,
    notes: r.notes ? String(r.notes) : null,
    created_by: r.created_by ? String(r.created_by) : null,
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  };
}

function toSettings(r: Record<string, unknown> | undefined): AttendanceSettings {
  if (!r) return DEFAULT_ATTENDANCE_SETTINGS;
  return {
    id: String(r.id || "primary"),
    timezone: String(r.timezone || "Asia/Kolkata"),
    present_counts_as_attended: Boolean(r.present_counts_as_attended),
    late_counts_as_attended: Boolean(r.late_counts_as_attended),
    late_weight_percent: Number(r.late_weight_percent ?? 100),
    authorised_leave_mode: r.authorised_leave_mode as AttendanceSettings["authorised_leave_mode"],
    excused_mode: r.excused_mode as AttendanceSettings["excused_mode"],
    not_applicable_excluded: Boolean(r.not_applicable_excluded),
    unmarked_excluded_before_finalise: Boolean(r.unmarked_excluded_before_finalise),
    default_late_threshold_minutes: Number(r.default_late_threshold_minutes ?? 15),
    allow_real_beneficiary_entry: Boolean(r.allow_real_beneficiary_entry),
    updated_by: r.updated_by ? String(r.updated_by) : null,
    updated_at: String(r.updated_at || new Date().toISOString()),
  };
}

export async function getAttendanceSettings(): Promise<AttendanceSettings> {
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return DEFAULT_ATTENDANCE_SETTINGS;
    const { data } = await sb.from("care_attendance_settings").select("*").eq("id", "primary").maybeSingle();
    return toSettings((data || undefined) as Record<string, unknown> | undefined);
  }
  const db = getCareSqliteDb();
  const row = db.prepare("SELECT * FROM care_attendance_settings WHERE id = 'primary'").get();
  return toSettings(row);
}

export async function updateAttendanceSettings(
  actor: CareStaffUser,
  patch: Partial<Omit<AttendanceSettings, "id" | "updated_by" | "updated_at">>,
  reason?: string
): Promise<AttendanceSettings> {
  const prev = await getAttendanceSettings();
  const now = new Date().toISOString();
  const next: AttendanceSettings = {
    ...prev,
    ...patch,
    timezone: "Asia/Kolkata",
    updated_by: actor.id,
    updated_at: now,
  };

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { error } = await sb.from("care_attendance_settings").upsert({
      id: "primary",
      timezone: next.timezone,
      present_counts_as_attended: next.present_counts_as_attended,
      late_counts_as_attended: next.late_counts_as_attended,
      late_weight_percent: next.late_weight_percent,
      authorised_leave_mode: next.authorised_leave_mode,
      excused_mode: next.excused_mode,
      not_applicable_excluded: next.not_applicable_excluded,
      unmarked_excluded_before_finalise: next.unmarked_excluded_before_finalise,
      default_late_threshold_minutes: next.default_late_threshold_minutes,
      allow_real_beneficiary_entry: next.allow_real_beneficiary_entry,
      updated_by: actor.id,
      updated_at: now,
    });
    if (error) throw new Error(error.message);
  } else {
    const db = getCareSqliteDb();
    db.prepare(`
      UPDATE care_attendance_settings SET
        timezone = ?,
        present_counts_as_attended = ?,
        late_counts_as_attended = ?,
        late_weight_percent = ?,
        authorised_leave_mode = ?,
        excused_mode = ?,
        not_applicable_excluded = ?,
        unmarked_excluded_before_finalise = ?,
        default_late_threshold_minutes = ?,
        allow_real_beneficiary_entry = ?,
        updated_by = ?,
        updated_at = ?
      WHERE id = 'primary'
    `).run(
      next.timezone,
      next.present_counts_as_attended ? 1 : 0,
      next.late_counts_as_attended ? 1 : 0,
      next.late_weight_percent,
      next.authorised_leave_mode,
      next.excused_mode,
      next.not_applicable_excluded ? 1 : 0,
      next.unmarked_excluded_before_finalise ? 1 : 0,
      next.default_late_threshold_minutes,
      next.allow_real_beneficiary_entry ? 1 : 0,
      actor.id,
      now
    );
  }

  await recordCareAuditEvent({
    actor,
    action: "SETTINGS_UPDATED",
    entityType: "attendance_settings",
    entityId: "primary",
    previousValue: prev,
    newValue: next,
    reason: reason || "Updated attendance rules",
  });
  return next;
}

export async function listProgrammes(includeInactive = false): Promise<CareProgramme[]> {
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return [];
    let q = sb.from("care_programmes").select("*").order("name");
    if (!includeInactive) q = q.eq("is_active", true);
    const { data } = await q;
    return (data || []).map((r) => toProgramme(r as Record<string, unknown>));
  }
  const db = getCareSqliteDb();
  const rows = includeInactive
    ? db.prepare("SELECT * FROM care_programmes ORDER BY name ASC").all()
    : db.prepare("SELECT * FROM care_programmes WHERE is_active = 1 ORDER BY name ASC").all();
  return rows.map(toProgramme);
}

export async function createProgramme(
  actor: CareStaffUser,
  input: {
    code: string;
    name: string;
    category: string;
    description?: string | null;
    participant_category: ParticipantType;
    requires_check_in_out: boolean;
    default_start_time?: string | null;
    default_end_time?: string | null;
    grace_period_minutes: number;
  }
): Promise<CareProgramme> {
  const id = `prog-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const cleanCode = input.code.trim().toUpperCase();

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data, error } = await sb
      .from("care_programmes")
      .insert({
        id,
        code: cleanCode,
        name: input.name.trim(),
        category: input.category.trim(),
        description: input.description?.trim() || null,
        participant_category: input.participant_category,
        requires_check_in_out: input.requires_check_in_out,
        default_start_time: input.default_start_time || null,
        default_end_time: input.default_end_time || null,
        grace_period_minutes: input.grace_period_minutes,
        is_active: true,
        created_by: actor.id,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    const created = toProgramme(data as Record<string, unknown>);
    await recordCareAuditEvent({ actor, action: "PROGRAMME_CREATED", entityType: "programme", entityId: created.id, newValue: created });
    return created;
  }

  const db = getCareSqliteDb();
  db.prepare(`
    INSERT INTO care_programmes (
      id, code, name, category, description, participant_category, requires_check_in_out,
      default_start_time, default_end_time, grace_period_minutes, is_active, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `).run(
    id,
    cleanCode,
    input.name.trim(),
    input.category.trim(),
    input.description?.trim() || null,
    input.participant_category,
    input.requires_check_in_out ? 1 : 0,
    input.default_start_time || null,
    input.default_end_time || null,
    input.grace_period_minutes,
    actor.id,
    now,
    now
  );
  const created = toProgramme(db.prepare("SELECT * FROM care_programmes WHERE id = ?").get(id)!);
  await recordCareAuditEvent({ actor, action: "PROGRAMME_CREATED", entityType: "programme", entityId: created.id, newValue: created });
  return created;
}

export async function updateProgramme(
  actor: CareStaffUser,
  id: string,
  patch: Partial<{
    name: string;
    category: string;
    description: string | null;
    requires_check_in_out: boolean;
    default_start_time: string | null;
    default_end_time: string | null;
    grace_period_minutes: number;
    is_active: boolean;
  }>
): Promise<CareProgramme> {
  const now = new Date().toISOString();
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data: prev } = await sb.from("care_programmes").select("*").eq("id", id).single();
    if (!prev) throw new Error("Programme not found.");
    const { data, error } = await sb
      .from("care_programmes")
      .update({
        ...patch,
        archived_at: patch.is_active === false ? now : patch.is_active === true ? null : prev.archived_at,
        updated_at: now,
      })
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const updated = toProgramme(data as Record<string, unknown>);
    await recordCareAuditEvent({ actor, action: "PROGRAMME_UPDATED", entityType: "programme", entityId: id, previousValue: prev, newValue: updated });
    return updated;
  }

  const db = getCareSqliteDb();
  const prevRow = db.prepare("SELECT * FROM care_programmes WHERE id = ?").get(id);
  if (!prevRow) throw new Error("Programme not found.");
  const prev = toProgramme(prevRow);
  const nextIsActive = patch.is_active ?? prev.is_active;
  db.prepare(`
    UPDATE care_programmes SET
      name = ?, category = ?, description = ?, requires_check_in_out = ?,
      default_start_time = ?, default_end_time = ?, grace_period_minutes = ?,
      is_active = ?, archived_at = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.name?.trim() ?? prev.name,
    patch.category?.trim() ?? prev.category,
    patch.description !== undefined ? patch.description : prev.description,
    (patch.requires_check_in_out ?? prev.requires_check_in_out) ? 1 : 0,
    patch.default_start_time !== undefined ? patch.default_start_time : prev.default_start_time,
    patch.default_end_time !== undefined ? patch.default_end_time : prev.default_end_time,
    patch.grace_period_minutes ?? prev.grace_period_minutes,
    nextIsActive ? 1 : 0,
    nextIsActive ? null : prev.archived_at || now,
    now,
    id
  );
  const updated = toProgramme(db.prepare("SELECT * FROM care_programmes WHERE id = ?").get(id)!);
  await recordCareAuditEvent({ actor, action: "PROGRAMME_UPDATED", entityType: "programme", entityId: id, previousValue: prev, newValue: updated });
  return updated;
}

export async function listGroups(programmeId?: string, includeInactive = false): Promise<CareGroup[]> {
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return [];
    let q = sb.from("care_groups").select("*").order("name");
    if (programmeId) q = q.eq("programme_id", programmeId);
    if (!includeInactive) q = q.eq("is_active", true);
    const { data } = await q;
    return (data || []).map((r) => toGroup(r as Record<string, unknown>));
  }
  const db = getCareSqliteDb();
  const clauses: string[] = [];
  const args: unknown[] = [];
  if (programmeId) {
    clauses.push("programme_id = ?");
    args.push(programmeId);
  }
  if (!includeInactive) {
    clauses.push("is_active = 1");
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return db.prepare(`SELECT * FROM care_groups ${where} ORDER BY name ASC`).all(...args).map(toGroup);
}

export async function createGroup(
  actor: CareStaffUser,
  input: {
    programme_id: string;
    code: string;
    name: string;
    schedule_note?: string | null;
    coordinator_user_id?: string | null;
  }
): Promise<CareGroup> {
  const id = `grp-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const cleanCode = input.code.trim().toUpperCase();

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data, error } = await sb
      .from("care_groups")
      .insert({
        id,
        programme_id: input.programme_id,
        code: cleanCode,
        name: input.name.trim(),
        schedule_note: input.schedule_note?.trim() || null,
        coordinator_user_id: input.coordinator_user_id || null,
        is_active: true,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    const created = toGroup(data as Record<string, unknown>);
    await recordCareAuditEvent({ actor, action: "GROUP_CREATED", entityType: "group", entityId: created.id, newValue: created });
    return created;
  }

  const db = getCareSqliteDb();
  db.prepare(`
    INSERT INTO care_groups (id, programme_id, code, name, schedule_note, coordinator_user_id, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    id,
    input.programme_id,
    cleanCode,
    input.name.trim(),
    input.schedule_note?.trim() || null,
    input.coordinator_user_id || null,
    now,
    now
  );
  const created = toGroup(db.prepare("SELECT * FROM care_groups WHERE id = ?").get(id)!);
  await recordCareAuditEvent({ actor, action: "GROUP_CREATED", entityType: "group", entityId: created.id, newValue: created });
  return created;
}

export async function listHolidays(filters?: { from?: string; to?: string; programmeId?: string }): Promise<CareHoliday[]> {
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return [];
    let q = sb.from("care_holidays").select("*").order("holiday_date");
    if (filters?.from) q = q.gte("holiday_date", filters.from);
    if (filters?.to) q = q.lte("holiday_date", filters.to);
    const { data } = await q;
    const rows = (data || []).map((r) => toHoliday(r as Record<string, unknown>));
    return filters?.programmeId
      ? rows.filter((h) => !h.programme_id || h.programme_id === filters.programmeId)
      : rows;
  }

  const db = getCareSqliteDb();
  const clauses: string[] = [];
  const args: unknown[] = [];
  if (filters?.from) {
    clauses.push("holiday_date >= ?");
    args.push(filters.from);
  }
  if (filters?.to) {
    clauses.push("holiday_date <= ?");
    args.push(filters.to);
  }
  if (filters?.programmeId) {
    clauses.push("(programme_id IS NULL OR programme_id = ?)");
    args.push(filters.programmeId);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return db.prepare(`SELECT * FROM care_holidays ${where} ORDER BY holiday_date ASC`).all(...args).map(toHoliday);
}

export async function createHoliday(
  actor: CareStaffUser,
  input: {
    holiday_date: string;
    title: string;
    holiday_type: CareHoliday["holiday_type"];
    programme_id?: string | null;
    notes?: string | null;
  }
): Promise<CareHoliday> {
  const id = `hol-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data, error } = await sb
      .from("care_holidays")
      .insert({
        id,
        holiday_date: input.holiday_date,
        title: input.title.trim(),
        holiday_type: input.holiday_type,
        programme_id: input.programme_id || null,
        notes: input.notes?.trim() || null,
        created_by: actor.id,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    const created = toHoliday(data as Record<string, unknown>);
    await recordCareAuditEvent({ actor, action: "HOLIDAY_CREATED", entityType: "holiday", entityId: id, newValue: created });
    return created;
  }

  const db = getCareSqliteDb();
  db.prepare(`
    INSERT INTO care_holidays (id, holiday_date, title, holiday_type, programme_id, notes, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.holiday_date,
    input.title.trim(),
    input.holiday_type,
    input.programme_id || null,
    input.notes?.trim() || null,
    actor.id,
    now,
    now
  );
  const created = toHoliday(db.prepare("SELECT * FROM care_holidays WHERE id = ?").get(id)!);
  await recordCareAuditEvent({ actor, action: "HOLIDAY_CREATED", entityType: "holiday", entityId: id, newValue: created });
  return created;
}

export async function deleteHoliday(actor: CareStaffUser, id: string): Promise<void> {
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data: prev } = await sb.from("care_holidays").select("*").eq("id", id).single();
    const { error } = await sb.from("care_holidays").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await recordCareAuditEvent({ actor, action: "HOLIDAY_DELETED", entityType: "holiday", entityId: id, previousValue: prev });
    return;
  }
  const db = getCareSqliteDb();
  const prev = db.prepare("SELECT * FROM care_holidays WHERE id = ?").get(id);
  if (!prev) throw new Error("Holiday not found.");
  db.prepare("DELETE FROM care_holidays WHERE id = ?").run(id);
  await recordCareAuditEvent({ actor, action: "HOLIDAY_DELETED", entityType: "holiday", entityId: id, previousValue: prev });
}

export async function listStaffUsers(): Promise<CareStaffUser[]> {
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return [];
    const { data } = await sb
      .from("care_staff_users")
      .select("id, email, full_name, role, phone, is_active, created_at, updated_at")
      .order("full_name");
    return (data || []).map((r) => ({
      id: String(r.id),
      email: String(r.email),
      full_name: String(r.full_name),
      role: r.role as CareRole,
      phone: r.phone ? String(r.phone) : null,
      is_active: Boolean(r.is_active),
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    }));
  }
  const db = getCareSqliteDb();
  return db
    .prepare("SELECT id, email, full_name, role, phone, is_active, created_at, updated_at FROM care_staff_users ORDER BY full_name ASC")
    .all()
    .map((r) => ({
      id: String(r.id),
      email: String(r.email),
      full_name: String(r.full_name),
      role: r.role as CareRole,
      phone: r.phone ? String(r.phone) : null,
      is_active: Boolean(r.is_active),
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    }));
}

export async function createStaffUser(
  actor: CareStaffUser,
  input: {
    email: string;
    full_name: string;
    role: CareRole;
    phone?: string | null;
    password: string;
  }
): Promise<CareStaffUser> {
  const cleanEmail = input.email.trim().toLowerCase();
  const now = new Date().toISOString();

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data: authCreated, error: authErr } = await sb.auth.admin.createUser({
      email: cleanEmail,
      password: input.password,
      email_confirm: true,
    });
    if (authErr || !authCreated.user) throw new Error(authErr?.message || "Failed to create Auth user.");
    const { data, error } = await sb
      .from("care_staff_users")
      .insert({
        id: authCreated.user.id,
        email: cleanEmail,
        full_name: input.full_name.trim(),
        role: input.role,
        phone: input.phone?.trim() || null,
        is_active: true,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    const created: CareStaffUser = {
      id: String(data.id),
      email: String(data.email),
      full_name: String(data.full_name),
      role: data.role as CareRole,
      phone: data.phone ? String(data.phone) : null,
      is_active: Boolean(data.is_active),
      created_at: String(data.created_at),
      updated_at: String(data.updated_at),
    };
    await recordCareAuditEvent({ actor, action: "STAFF_USER_CREATED", entityType: "staff_user", entityId: created.id, newValue: { email: created.email, role: created.role } });
    return created;
  }

  const db = getCareSqliteDb();
  const existing = db.prepare("SELECT id FROM care_staff_users WHERE lower(email) = ?").get(cleanEmail);
  if (existing) throw new Error("A staff account with this email already exists.");

  const id = `care-usr-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO care_staff_users (id, email, full_name, role, phone, password_hash, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    id,
    cleanEmail,
    input.full_name.trim(),
    input.role,
    input.phone?.trim() || null,
    hashCarePassword(input.password),
    now,
    now
  );
  const created: CareStaffUser = {
    id,
    email: cleanEmail,
    full_name: input.full_name.trim(),
    role: input.role,
    phone: input.phone?.trim() || null,
    is_active: true,
    created_at: now,
    updated_at: now,
  };
  await recordCareAuditEvent({ actor, action: "STAFF_USER_CREATED", entityType: "staff_user", entityId: id, newValue: { email: created.email, role: created.role } });
  return created;
}

export async function updateStaffUser(
  actor: CareStaffUser,
  userId: string,
  patch: Partial<{ full_name: string; role: CareRole; phone: string | null; is_active: boolean; password: string }>
): Promise<CareStaffUser> {
  const now = new Date().toISOString();
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data: prev } = await sb.from("care_staff_users").select("*").eq("id", userId).single();
    if (!prev) throw new Error("Staff account not found.");
    if (patch.password) {
      await sb.auth.admin.updateUserById(userId, { password: patch.password });
    }
    const { data, error } = await sb
      .from("care_staff_users")
      .update({
        full_name: patch.full_name?.trim() ?? prev.full_name,
        role: patch.role ?? prev.role,
        phone: patch.phone !== undefined ? patch.phone : prev.phone,
        is_active: patch.is_active ?? prev.is_active,
        updated_at: now,
      })
      .eq("id", userId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await recordCareAuditEvent({
      actor,
      action: "STAFF_USER_UPDATED",
      entityType: "staff_user",
      entityId: userId,
      previousValue: { role: prev.role, is_active: prev.is_active },
      newValue: { role: data.role, is_active: data.is_active },
    });
    return {
      id: String(data.id),
      email: String(data.email),
      full_name: String(data.full_name),
      role: data.role as CareRole,
      phone: data.phone ? String(data.phone) : null,
      is_active: Boolean(data.is_active),
      created_at: String(data.created_at),
      updated_at: String(data.updated_at),
    };
  }

  const db = getCareSqliteDb();
  const prev = db.prepare("SELECT * FROM care_staff_users WHERE id = ?").get(userId);
  if (!prev) throw new Error("Staff account not found.");
  const nextPasswordHash = patch.password ? hashCarePassword(patch.password) : String(prev.password_hash);
  db.prepare(`
    UPDATE care_staff_users SET full_name = ?, role = ?, phone = ?, is_active = ?, password_hash = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.full_name?.trim() ?? String(prev.full_name),
    patch.role ?? String(prev.role),
    patch.phone !== undefined ? patch.phone : (prev.phone ? String(prev.phone) : null),
    (patch.is_active ?? Boolean(prev.is_active)) ? 1 : 0,
    nextPasswordHash,
    now,
    userId
  );
  const updatedRow = db.prepare("SELECT id, email, full_name, role, phone, is_active, created_at, updated_at FROM care_staff_users WHERE id = ?").get(userId)!;
  await recordCareAuditEvent({
    actor,
    action: "STAFF_USER_UPDATED",
    entityType: "staff_user",
    entityId: userId,
    previousValue: { role: prev.role, is_active: Boolean(prev.is_active) },
    newValue: { role: updatedRow.role, is_active: Boolean(updatedRow.is_active) },
  });
  return {
    id: String(updatedRow.id),
    email: String(updatedRow.email),
    full_name: String(updatedRow.full_name),
    role: updatedRow.role as CareRole,
    phone: updatedRow.phone ? String(updatedRow.phone) : null,
    is_active: Boolean(updatedRow.is_active),
    created_at: String(updatedRow.created_at),
    updated_at: String(updatedRow.updated_at),
  };
}

export async function listStaffAssignments(userId?: string): Promise<StaffAssignment[]> {
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return [];
    let q = sb.from("care_staff_assignments").select("*").order("created_at", { ascending: false });
    if (userId) q = q.eq("user_id", userId);
    const { data } = await q;
    return (data || []).map((r) => ({
      id: String(r.id),
      user_id: String(r.user_id),
      programme_id: String(r.programme_id),
      group_id: r.group_id ? String(r.group_id) : null,
      assignment_role: String(r.assignment_role),
      is_active: Boolean(r.is_active),
      assigned_by: r.assigned_by ? String(r.assigned_by) : null,
      created_at: String(r.created_at),
    }));
  }
  const db = getCareSqliteDb();
  const rows = userId
    ? db.prepare("SELECT * FROM care_staff_assignments WHERE user_id = ? ORDER BY created_at DESC").all(userId)
    : db.prepare("SELECT * FROM care_staff_assignments ORDER BY created_at DESC").all();
  return rows.map((r) => ({
    id: String(r.id),
    user_id: String(r.user_id),
    programme_id: String(r.programme_id),
    group_id: r.group_id ? String(r.group_id) : null,
    assignment_role: String(r.assignment_role),
    is_active: Boolean(r.is_active),
    assigned_by: r.assigned_by ? String(r.assigned_by) : null,
    created_at: String(r.created_at),
  }));
}

export async function createStaffAssignment(
  actor: CareStaffUser,
  input: { user_id: string; programme_id: string; group_id?: string | null; assignment_role?: string }
): Promise<StaffAssignment> {
  const id = `asg-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data, error } = await sb
      .from("care_staff_assignments")
      .insert({
        id,
        user_id: input.user_id,
        programme_id: input.programme_id,
        group_id: input.group_id || null,
        assignment_role: input.assignment_role || "marker",
        is_active: true,
        assigned_by: actor.id,
        created_at: now,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await recordCareAuditEvent({ actor, action: "STAFF_ASSIGNED", entityType: "staff_assignment", entityId: id, newValue: input });
    return {
      id: String(data.id),
      user_id: String(data.user_id),
      programme_id: String(data.programme_id),
      group_id: data.group_id ? String(data.group_id) : null,
      assignment_role: String(data.assignment_role),
      is_active: Boolean(data.is_active),
      assigned_by: data.assigned_by ? String(data.assigned_by) : null,
      created_at: String(data.created_at),
    };
  }

  const db = getCareSqliteDb();
  db.prepare(`
    INSERT INTO care_staff_assignments (id, user_id, programme_id, group_id, assignment_role, is_active, assigned_by, created_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
  `).run(id, input.user_id, input.programme_id, input.group_id || null, input.assignment_role || "marker", actor.id, now);
  await recordCareAuditEvent({ actor, action: "STAFF_ASSIGNED", entityType: "staff_assignment", entityId: id, newValue: input });
  return {
    id,
    user_id: input.user_id,
    programme_id: input.programme_id,
    group_id: input.group_id || null,
    assignment_role: input.assignment_role || "marker",
    is_active: true,
    assigned_by: actor.id,
    created_at: now,
  };
}

export async function removeStaffAssignment(actor: CareStaffUser, id: string): Promise<void> {
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { error } = await sb.from("care_staff_assignments").delete().eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const db = getCareSqliteDb();
    db.prepare("DELETE FROM care_staff_assignments WHERE id = ?").run(id);
  }
  await recordCareAuditEvent({ actor, action: "STAFF_ASSIGNMENT_REMOVED", entityType: "staff_assignment", entityId: id });
}

export async function listExternalDeviceTokens(): Promise<ExternalDeviceToken[]> {
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return [];
    const { data } = await sb
      .from("care_external_device_tokens")
      .select("id, device_name, device_type, programme_id, token_prefix, is_active, last_used_at, created_by, created_at")
      .order("created_at", { ascending: false });
    return (data || []).map((r) => ({
      id: String(r.id),
      device_name: String(r.device_name),
      device_type: r.device_type as ExternalDeviceToken["device_type"],
      programme_id: String(r.programme_id),
      token_prefix: String(r.token_prefix),
      is_active: Boolean(r.is_active),
      last_used_at: r.last_used_at ? String(r.last_used_at) : null,
      created_by: r.created_by ? String(r.created_by) : null,
      created_at: String(r.created_at),
    }));
  }
  const db = getCareSqliteDb();
  return db
    .prepare("SELECT id, device_name, device_type, programme_id, token_prefix, is_active, last_used_at, created_by, created_at FROM care_external_device_tokens ORDER BY created_at DESC")
    .all()
    .map((r) => ({
      id: String(r.id),
      device_name: String(r.device_name),
      device_type: r.device_type as ExternalDeviceToken["device_type"],
      programme_id: String(r.programme_id),
      token_prefix: String(r.token_prefix),
      is_active: Boolean(r.is_active),
      last_used_at: r.last_used_at ? String(r.last_used_at) : null,
      created_by: r.created_by ? String(r.created_by) : null,
      created_at: String(r.created_at),
    }));
}
