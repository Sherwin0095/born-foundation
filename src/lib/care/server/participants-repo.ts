// ============================================================
// BORN CARE — BENEFICIARY & PARTICIPANT REPOSITORY
// Auto-generated IDs, automatic age calculation, duplicate
// detection, archive/restore, private photo handling, and
// bulk Excel import/template support.
// ============================================================

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { hasCarePermission } from "../rbac";
import { resolveCareDriver } from "../supabase/config";
import { createCareSupabaseServiceClient } from "../supabase/server";
import { calculateAgeYears, getTodayKolkataDate } from "../timezone";
import { getAttendanceSettings } from "./admin-repo";
import { recordCareAuditEvent } from "./audit";
import { getAssignedScopesForUser, userCanAccessProgrammeOrGroup } from "./auth";
import { getCareSqliteDb } from "./sqlite-db";
import type {
  CareParticipant,
  CareStaffUser,
  EnrolmentStatus,
  ParticipantType,
} from "../types";

const PREFIX_MAP: Record<ParticipantType, string> = {
  beneficiary: "BF-BEN",
  women_participant: "BF-WDP",
  staff: "BF-STF",
  volunteer: "BF-VOL",
};

function toParticipant(r: Record<string, unknown>, includeRestricted: boolean): CareParticipant {
  const dob = r.date_of_birth ? String(r.date_of_birth).slice(0, 10) : null;
  return {
    id: String(r.id),
    participant_code: String(r.participant_code),
    participant_type: r.participant_type as ParticipantType,
    full_name: String(r.full_name),
    date_of_birth: dob,
    age_years: calculateAgeYears(dob),
    gender: r.gender ? String(r.gender) : null,
    joining_date: String(r.joining_date).slice(0, 10),
    enrolment_status: r.enrolment_status as EnrolmentStatus,
    primary_programme_id: String(r.primary_programme_id),
    primary_group_id: r.primary_group_id ? String(r.primary_group_id) : null,
    photo_storage_key: r.photo_storage_key ? String(r.photo_storage_key) : null,
    restricted_notes: includeRestricted && r.restricted_notes ? String(r.restricted_notes) : null,
    guardian_contact_ref: includeRestricted && r.guardian_contact_ref ? String(r.guardian_contact_ref) : null,
    external_badge_token: r.external_badge_token ? String(r.external_badge_token) : null,
    is_synthetic: Boolean(r.is_synthetic),
    created_by: r.created_by ? String(r.created_by) : null,
    archived_by: r.archived_by ? String(r.archived_by) : null,
    archived_at: r.archived_at ? String(r.archived_at) : null,
    archive_reason: r.archive_reason ? String(r.archive_reason) : null,
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  };
}

export async function listParticipants(
  user: CareStaffUser,
  filters?: {
    participant_type?: ParticipantType;
    programme_id?: string;
    group_id?: string;
    status?: EnrolmentStatus | "all";
    search?: string;
  }
): Promise<CareParticipant[]> {
  const includeRestricted = hasCarePermission(user.role, "view_restricted_notes");
  const scopes = await getAssignedScopesForUser(user);

  let rows: Record<string, unknown>[] = [];
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return [];
    let q = sb.from("care_participants").select("*").order("participant_code");
    if (filters?.participant_type) q = q.eq("participant_type", filters.participant_type);
    if (filters?.programme_id) q = q.eq("primary_programme_id", filters.programme_id);
    if (filters?.group_id) q = q.eq("primary_group_id", filters.group_id);
    if (filters?.status && filters.status !== "all") q = q.eq("enrolment_status", filters.status);
    const { data } = await q;
    rows = (data || []) as Record<string, unknown>[];
  } else {
    const db = getCareSqliteDb();
    const clauses: string[] = [];
    const args: unknown[] = [];
    if (filters?.participant_type) {
      clauses.push("participant_type = ?");
      args.push(filters.participant_type);
    }
    if (filters?.programme_id) {
      clauses.push("primary_programme_id = ?");
      args.push(filters.programme_id);
    }
    if (filters?.group_id) {
      clauses.push("primary_group_id = ?");
      args.push(filters.group_id);
    }
    if (filters?.status && filters.status !== "all") {
      clauses.push("enrolment_status = ?");
      args.push(filters.status);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    rows = db.prepare(`SELECT * FROM care_participants ${where} ORDER BY participant_code ASC`).all(...args);
  }

  let list = rows.map((r) => toParticipant(r, includeRestricted));

  if (!scopes.unrestricted) {
    list = list.filter((p) => {
      if (!scopes.groupIdsByProgramme.has(p.primary_programme_id)) return false;
      const allowedGroups = scopes.groupIdsByProgramme.get(p.primary_programme_id);
      if (allowedGroups === null) return true;
      return Boolean(p.primary_group_id && allowedGroups?.has(p.primary_group_id));
    });
  }

  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    list = list.filter(
      (p) =>
        p.full_name.toLowerCase().includes(q) ||
        p.participant_code.toLowerCase().includes(q)
    );
  }

  return list;
}

export async function getParticipantById(
  user: CareStaffUser,
  id: string
): Promise<CareParticipant | null> {
  const includeRestricted = hasCarePermission(user.role, "view_restricted_notes");
  let row: Record<string, unknown> | undefined;

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return null;
    const { data } = await sb.from("care_participants").select("*").eq("id", id).maybeSingle();
    row = (data || undefined) as Record<string, unknown> | undefined;
  } else {
    const db = getCareSqliteDb();
    row = db.prepare("SELECT * FROM care_participants WHERE id = ?").get(id);
  }

  if (!row) return null;
  const participant = toParticipant(row, includeRestricted);
  const allowed = await userCanAccessProgrammeOrGroup(
    user,
    participant.primary_programme_id,
    participant.primary_group_id
  );
  if (!allowed) return null;
  return participant;
}

export async function findDuplicateParticipants(input: {
  full_name: string;
  date_of_birth?: string | null;
  primary_programme_id: string;
}): Promise<CareParticipant[]> {
  const normName = input.full_name.trim().toLowerCase().replace(/\s+/g, " ");
  let rows: Record<string, unknown>[] = [];

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return [];
    const { data } = await sb.from("care_participants").select("*").neq("enrolment_status", "archived");
    rows = (data || []) as Record<string, unknown>[];
  } else {
    const db = getCareSqliteDb();
    rows = db.prepare("SELECT * FROM care_participants WHERE enrolment_status != 'archived'").all();
  }

  return rows
    .filter((r) => {
      const existingName = String(r.full_name).trim().toLowerCase().replace(/\s+/g, " ");
      if (existingName !== normName) return false;
      if (input.date_of_birth && r.date_of_birth) {
        return String(r.date_of_birth).slice(0, 10) === input.date_of_birth;
      }
      return String(r.primary_programme_id) === input.primary_programme_id;
    })
    .map((r) => toParticipant(r, false));
}

async function generateNextParticipantCode(type: ParticipantType): Promise<string> {
  const year = getTodayKolkataDate().slice(0, 4);
  const prefix = `${PREFIX_MAP[type]}-${year}-`;

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data } = await sb
      .from("care_participants")
      .select("participant_code")
      .like("participant_code", `${prefix}%`)
      .order("participant_code", { ascending: false })
      .limit(1);
    const last = data?.[0]?.participant_code ? String(data[0].participant_code) : null;
    const seq = last ? Number(last.split("-").pop() || "0") + 1 : 1;
    return `${prefix}${String(seq).padStart(4, "0")}`;
  }

  const db = getCareSqliteDb();
  const row = db
    .prepare("SELECT participant_code FROM care_participants WHERE participant_code LIKE ? ORDER BY participant_code DESC LIMIT 1")
    .get(`${prefix}%`);
  const last = row?.participant_code ? String(row.participant_code) : null;
  const seq = last ? Number(last.split("-").pop() || "0") + 1 : 1;
  return `${prefix}${String(seq).padStart(4, "0")}`;
}

export interface CreateParticipantInput {
  participant_type: ParticipantType;
  full_name: string;
  date_of_birth?: string | null;
  gender?: string | null;
  joining_date: string;
  primary_programme_id: string;
  primary_group_id?: string | null;
  restricted_notes?: string | null;
  guardian_contact_ref?: string | null;
  is_synthetic?: boolean;
  confirm_duplicate?: boolean;
}

export async function createParticipant(
  actor: CareStaffUser,
  input: CreateParticipantInput
): Promise<{ participant?: CareParticipant; duplicateMatches?: CareParticipant[]; blockedBySafeguarding?: boolean }> {
  const settings = await getAttendanceSettings();
  const isSynthetic = input.is_synthetic ?? !settings.allow_real_beneficiary_entry;
  if (!isSynthetic && !settings.allow_real_beneficiary_entry) {
    return { blockedBySafeguarding: true };
  }

  const allowed = await userCanAccessProgrammeOrGroup(actor, input.primary_programme_id, input.primary_group_id);
  if (!allowed) {
    throw new Error("Access denied: you are not assigned to this programme or group.");
  }

  if (!input.confirm_duplicate) {
    const duplicates = await findDuplicateParticipants({
      full_name: input.full_name,
      date_of_birth: input.date_of_birth,
      primary_programme_id: input.primary_programme_id,
    });
    if (duplicates.length > 0) {
      return { duplicateMatches: duplicates };
    }
  }

  const id = `part-${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const badgeToken = `BC-${crypto.randomBytes(8).toString("hex")}`;

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const participantCode = await generateNextParticipantCode(input.participant_type);
    const { data, error } = await sb
      .from("care_participants")
      .insert({
        id,
        participant_code: participantCode,
        participant_type: input.participant_type,
        full_name: input.full_name.trim(),
        date_of_birth: input.date_of_birth || null,
        gender: input.gender || null,
        joining_date: input.joining_date,
        enrolment_status: "active",
        primary_programme_id: input.primary_programme_id,
        primary_group_id: input.primary_group_id || null,
        restricted_notes: input.restricted_notes?.trim() || null,
        guardian_contact_ref: input.guardian_contact_ref?.trim() || null,
        external_badge_token: badgeToken,
        is_synthetic: isSynthetic,
        created_by: actor.id,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await sb.from("care_enrolments").insert({
      id: `enr-${crypto.randomUUID().slice(0, 10)}`,
      participant_id: id,
      programme_id: input.primary_programme_id,
      group_id: input.primary_group_id || null,
      enrolled_from: input.joining_date,
      status: "active",
      created_by: actor.id,
      created_at: now,
      updated_at: now,
    });
    const created = toParticipant(data as Record<string, unknown>, true);
    await recordCareAuditEvent({
      actor,
      action: "PARTICIPANT_CREATED",
      entityType: "participant",
      entityId: created.id,
      newValue: { participant_code: created.participant_code, participant_type: created.participant_type, is_synthetic: isSynthetic },
    });
    return { participant: created };
  }

  const db = getCareSqliteDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const participantCode = await generateNextParticipantCode(input.participant_type);
    db.prepare(`
      INSERT INTO care_participants (
        id, participant_code, participant_type, full_name, date_of_birth, gender, joining_date,
        enrolment_status, primary_programme_id, primary_group_id, restricted_notes, guardian_contact_ref,
        external_badge_token, is_synthetic, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      participantCode,
      input.participant_type,
      input.full_name.trim(),
      input.date_of_birth || null,
      input.gender || null,
      input.joining_date,
      input.primary_programme_id,
      input.primary_group_id || null,
      input.restricted_notes?.trim() || null,
      input.guardian_contact_ref?.trim() || null,
      badgeToken,
      isSynthetic ? 1 : 0,
      actor.id,
      now,
      now
    );

    db.prepare(`
      INSERT INTO care_enrolments (id, participant_id, programme_id, group_id, enrolled_from, status, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)
    `).run(
      `enr-${crypto.randomUUID().slice(0, 10)}`,
      id,
      input.primary_programme_id,
      input.primary_group_id || null,
      input.joining_date,
      actor.id,
      now,
      now
    );

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const created = toParticipant(db.prepare("SELECT * FROM care_participants WHERE id = ?").get(id)!, true);
  await recordCareAuditEvent({
    actor,
    action: "PARTICIPANT_CREATED",
    entityType: "participant",
    entityId: created.id,
    newValue: { participant_code: created.participant_code, participant_type: created.participant_type, is_synthetic: isSynthetic },
  });
  return { participant: created };
}

export async function updateParticipant(
  actor: CareStaffUser,
  id: string,
  patch: Partial<{
    full_name: string;
    date_of_birth: string | null;
    gender: string | null;
    joining_date: string;
    enrolment_status: EnrolmentStatus;
    primary_programme_id: string;
    primary_group_id: string | null;
    restricted_notes: string | null;
    guardian_contact_ref: string | null;
    photo_storage_key: string | null;
  }>
): Promise<CareParticipant> {
  const existing = await getParticipantById(actor, id);
  if (!existing) throw new Error("Participant not found or outside your programme scope.");

  const now = new Date().toISOString();
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data, error } = await sb
      .from("care_participants")
      .update({
        ...patch,
        updated_at: now,
      })
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const updated = toParticipant(data as Record<string, unknown>, hasCarePermission(actor.role, "view_restricted_notes"));
    await recordCareAuditEvent({ actor, action: "PARTICIPANT_UPDATED", entityType: "participant", entityId: id, previousValue: { enrolment_status: existing.enrolment_status }, newValue: { enrolment_status: updated.enrolment_status } });
    return updated;
  }

  const db = getCareSqliteDb();
  const row = db.prepare("SELECT * FROM care_participants WHERE id = ?").get(id)!;
  db.prepare(`
    UPDATE care_participants SET
      full_name = ?, date_of_birth = ?, gender = ?, joining_date = ?, enrolment_status = ?,
      primary_programme_id = ?, primary_group_id = ?, restricted_notes = ?, guardian_contact_ref = ?,
      photo_storage_key = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.full_name?.trim() ?? String(row.full_name),
    patch.date_of_birth !== undefined ? patch.date_of_birth : (row.date_of_birth ? String(row.date_of_birth) : null),
    patch.gender !== undefined ? patch.gender : (row.gender ? String(row.gender) : null),
    patch.joining_date ?? String(row.joining_date),
    patch.enrolment_status ?? String(row.enrolment_status),
    patch.primary_programme_id ?? String(row.primary_programme_id),
    patch.primary_group_id !== undefined ? patch.primary_group_id : (row.primary_group_id ? String(row.primary_group_id) : null),
    patch.restricted_notes !== undefined ? patch.restricted_notes : (row.restricted_notes ? String(row.restricted_notes) : null),
    patch.guardian_contact_ref !== undefined ? patch.guardian_contact_ref : (row.guardian_contact_ref ? String(row.guardian_contact_ref) : null),
    patch.photo_storage_key !== undefined ? patch.photo_storage_key : (row.photo_storage_key ? String(row.photo_storage_key) : null),
    now,
    id
  );
  const updated = toParticipant(
    db.prepare("SELECT * FROM care_participants WHERE id = ?").get(id)!,
    hasCarePermission(actor.role, "view_restricted_notes")
  );
  await recordCareAuditEvent({
    actor,
    action: "PARTICIPANT_UPDATED",
    entityType: "participant",
    entityId: id,
    previousValue: { enrolment_status: existing.enrolment_status, primary_group_id: existing.primary_group_id },
    newValue: { enrolment_status: updated.enrolment_status, primary_group_id: updated.primary_group_id },
  });
  return updated;
}

export async function archiveOrRestoreParticipant(
  actor: CareStaffUser,
  id: string,
  action: "archive" | "restore",
  reason: string
): Promise<CareParticipant> {
  const existing = await getParticipantById(actor, id);
  if (!existing) throw new Error("Participant not found or outside your programme scope.");

  const now = new Date().toISOString();
  const nextStatus: EnrolmentStatus = action === "archive" ? "archived" : "active";

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data, error } = await sb
      .from("care_participants")
      .update({
        enrolment_status: nextStatus,
        archived_by: action === "archive" ? actor.id : null,
        archived_at: action === "archive" ? now : null,
        archive_reason: action === "archive" ? reason.trim() : null,
        updated_at: now,
      })
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await recordCareAuditEvent({
      actor,
      action: action === "archive" ? "PARTICIPANT_ARCHIVED" : "PARTICIPANT_RESTORED",
      entityType: "participant",
      entityId: id,
      reason,
    });
    return toParticipant(data as Record<string, unknown>, hasCarePermission(actor.role, "view_restricted_notes"));
  }

  const db = getCareSqliteDb();
  db.prepare(`
    UPDATE care_participants SET
      enrolment_status = ?, archived_by = ?, archived_at = ?, archive_reason = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextStatus,
    action === "archive" ? actor.id : null,
    action === "archive" ? now : null,
    action === "archive" ? reason.trim() : null,
    now,
    id
  );
  await recordCareAuditEvent({
    actor,
    action: action === "archive" ? "PARTICIPANT_ARCHIVED" : "PARTICIPANT_RESTORED",
    entityType: "participant",
    entityId: id,
    reason,
  });
  return toParticipant(
    db.prepare("SELECT * FROM care_participants WHERE id = ?").get(id)!,
    hasCarePermission(actor.role, "view_restricted_notes")
  );
}

export async function savePrivateParticipantPhoto(
  actor: CareStaffUser,
  participantId: string,
  mimeType: string,
  buffer: Buffer
): Promise<string> {
  const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  const key = `${participantId}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { error } = await sb.storage
      .from("care-beneficiary-photos")
      .upload(key, buffer, { contentType: mimeType, upsert: true });
    if (error) throw new Error(error.message);
  } else {
    const dir = path.resolve(process.cwd(), ".private", "care-photos");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, key), buffer);
  }

  await updateParticipant(actor, participantId, { photo_storage_key: key });
  await recordCareAuditEvent({
    actor,
    action: "PARTICIPANT_PHOTO_UPDATED",
    entityType: "participant",
    entityId: participantId,
    newValue: { photo_storage_key: key },
  });
  return key;
}

export async function readPrivateParticipantPhoto(
  user: CareStaffUser,
  participantId: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const participant = await getParticipantById(user, participantId);
  if (!participant?.photo_storage_key) return null;

  const key = path.basename(participant.photo_storage_key);
  const ext = path.extname(key).toLowerCase();
  const mimeType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return null;
    const { data, error } = await sb.storage.from("care-beneficiary-photos").download(key);
    if (error || !data) return null;
    const arr = await data.arrayBuffer();
    return { buffer: Buffer.from(arr), mimeType };
  }

  const filePath = path.resolve(process.cwd(), ".private", "care-photos", key);
  if (!fs.existsSync(filePath)) return null;
  return { buffer: fs.readFileSync(filePath), mimeType };
}
