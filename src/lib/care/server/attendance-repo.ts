// ============================================================
// BORN CARE — ATTENDANCE SESSIONS, MARKING & CORRECTIONS REPO
// Enforces programme/group scoping, duplicate prevention,
// optimistic concurrency protection, and controlled corrections.
// ============================================================

import crypto from "node:crypto";
import { computeAttendanceSummary, isParticipantEligibleOnDate } from "../calculations";
import { canTransitionSessionStatus, hasCarePermission } from "../rbac";
import { resolveCareDriver } from "../supabase/config";
import { createCareSupabaseServiceClient } from "../supabase/server";
import { computeTimeTrackingFlags, getCurrentKolkataTimeHHMM, getTodayKolkataDate } from "../timezone";
import { getAttendanceSettings, listHolidays, listProgrammes } from "./admin-repo";
import { recordCareAuditEvent } from "./audit";
import { getAssignedScopesForUser, userCanAccessProgrammeOrGroup } from "./auth";
import { listParticipants } from "./participants-repo";
import { getCareSqliteDb } from "./sqlite-db";
import type {
  AttendanceCorrection,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  CareHoliday,
  CareParticipant,
  CareStaffUser,
  ParticipantType,
  RecordingMethod,
  SessionStatus,
  SessionType,
} from "../types";
import type { ExternalDeviceCheckInPayload, ExternalDeviceCheckInResponse } from "../contracts/devices";

function toSession(r: Record<string, unknown>): AttendanceSession {
  return {
    id: String(r.id),
    session_code: String(r.session_code),
    title: String(r.title),
    session_type: r.session_type as SessionType,
    participant_category: r.participant_category as ParticipantType,
    programme_id: String(r.programme_id),
    group_id: r.group_id ? String(r.group_id) : null,
    session_date: String(r.session_date).slice(0, 10),
    scheduled_start_time: r.scheduled_start_time ? String(r.scheduled_start_time) : null,
    scheduled_end_time: r.scheduled_end_time ? String(r.scheduled_end_time) : null,
    requires_time_tracking: Boolean(r.requires_time_tracking),
    status: r.status as SessionStatus,
    event_reference_id: r.event_reference_id ? String(r.event_reference_id) : null,
    event_title: r.event_title ? String(r.event_title) : null,
    expected_count: r.expected_count !== null && r.expected_count !== undefined ? Number(r.expected_count) : null,
    notes: r.notes ? String(r.notes) : null,
    version: Number(r.version ?? 1),
    created_by: r.created_by ? String(r.created_by) : null,
    submitted_by: r.submitted_by ? String(r.submitted_by) : null,
    submitted_at: r.submitted_at ? String(r.submitted_at) : null,
    reviewed_by: r.reviewed_by ? String(r.reviewed_by) : null,
    reviewed_at: r.reviewed_at ? String(r.reviewed_at) : null,
    finalised_by: r.finalised_by ? String(r.finalised_by) : null,
    finalised_at: r.finalised_at ? String(r.finalised_at) : null,
    reopened_by: r.reopened_by ? String(r.reopened_by) : null,
    reopened_at: r.reopened_at ? String(r.reopened_at) : null,
    reopen_reason: r.reopen_reason ? String(r.reopen_reason) : null,
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  };
}

function toRecord(r: Record<string, unknown>): AttendanceRecord {
  return {
    id: String(r.id),
    session_id: String(r.session_id),
    participant_id: String(r.participant_id),
    status: r.status as AttendanceStatus,
    check_in_time: r.check_in_time ? String(r.check_in_time) : null,
    check_out_time: r.check_out_time ? String(r.check_out_time) : null,
    is_late_arrival: Boolean(r.is_late_arrival),
    is_early_departure: Boolean(r.is_early_departure),
    duration_minutes: r.duration_minutes !== null && r.duration_minutes !== undefined ? Number(r.duration_minutes) : null,
    reason: r.reason ? String(r.reason) : null,
    recording_method: (r.recording_method || "manual") as RecordingMethod,
    recorded_by: r.recorded_by ? String(r.recorded_by) : null,
    recorded_at: String(r.recorded_at),
    updated_by: r.updated_by ? String(r.updated_by) : null,
    updated_at: String(r.updated_at),
    version: Number(r.version ?? 1),
  };
}

function toCorrection(r: Record<string, unknown>): AttendanceCorrection {
  return {
    id: String(r.id),
    attendance_record_id: String(r.attendance_record_id),
    session_id: String(r.session_id),
    participant_id: String(r.participant_id),
    previous_status: r.previous_status as AttendanceStatus,
    new_status: r.new_status as AttendanceStatus,
    previous_check_in: r.previous_check_in ? String(r.previous_check_in) : null,
    new_check_in: r.new_check_in ? String(r.new_check_in) : null,
    previous_check_out: r.previous_check_out ? String(r.previous_check_out) : null,
    new_check_out: r.new_check_out ? String(r.new_check_out) : null,
    reason: String(r.reason),
    correction_status: r.correction_status as AttendanceCorrection["correction_status"],
    requested_by: r.requested_by ? String(r.requested_by) : null,
    approved_by: r.approved_by ? String(r.approved_by) : null,
    created_at: String(r.created_at),
    reviewed_at: r.reviewed_at ? String(r.reviewed_at) : null,
  };
}

export async function listSessions(
  user: CareStaffUser,
  filters?: {
    date?: string;
    fromDate?: string;
    toDate?: string;
    programmeId?: string;
    groupId?: string;
    participantCategory?: ParticipantType;
    status?: SessionStatus;
  }
): Promise<AttendanceSession[]> {
  const scopes = await getAssignedScopesForUser(user);
  let rows: Record<string, unknown>[] = [];

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return [];
    let q = sb.from("care_attendance_sessions").select("*").order("session_date", { ascending: false }).order("created_at", { ascending: false });
    if (filters?.date) q = q.eq("session_date", filters.date);
    if (filters?.fromDate) q = q.gte("session_date", filters.fromDate);
    if (filters?.toDate) q = q.lte("session_date", filters.toDate);
    if (filters?.programmeId) q = q.eq("programme_id", filters.programmeId);
    if (filters?.groupId) q = q.eq("group_id", filters.groupId);
    if (filters?.participantCategory) q = q.eq("participant_category", filters.participantCategory);
    if (filters?.status) q = q.eq("status", filters.status);
    const { data } = await q;
    rows = (data || []) as Record<string, unknown>[];
  } else {
    const db = getCareSqliteDb();
    const clauses: string[] = [];
    const args: unknown[] = [];
    if (filters?.date) {
      clauses.push("session_date = ?");
      args.push(filters.date);
    }
    if (filters?.fromDate) {
      clauses.push("session_date >= ?");
      args.push(filters.fromDate);
    }
    if (filters?.toDate) {
      clauses.push("session_date <= ?");
      args.push(filters.toDate);
    }
    if (filters?.programmeId) {
      clauses.push("programme_id = ?");
      args.push(filters.programmeId);
    }
    if (filters?.groupId) {
      clauses.push("group_id = ?");
      args.push(filters.groupId);
    }
    if (filters?.participantCategory) {
      clauses.push("participant_category = ?");
      args.push(filters.participantCategory);
    }
    if (filters?.status) {
      clauses.push("status = ?");
      args.push(filters.status);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    rows = db.prepare(`SELECT * FROM care_attendance_sessions ${where} ORDER BY session_date DESC, created_at DESC`).all(...args);
  }

  let sessions = rows.map(toSession);
  if (!scopes.unrestricted) {
    sessions = sessions.filter((s) => {
      if (!scopes.groupIdsByProgramme.has(s.programme_id)) return false;
      const allowedGroups = scopes.groupIdsByProgramme.get(s.programme_id);
      if (allowedGroups === null) return true;
      return !s.group_id || (allowedGroups?.has(s.group_id) ?? false);
    });
  }
  return sessions;
}

export async function getSessionRowById(id: string): Promise<AttendanceSession | null> {
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return null;
    const { data } = await sb.from("care_attendance_sessions").select("*").eq("id", id).maybeSingle();
    return data ? toSession(data as Record<string, unknown>) : null;
  }
  const db = getCareSqliteDb();
  const row = db.prepare("SELECT * FROM care_attendance_sessions WHERE id = ?").get(id);
  return row ? toSession(row) : null;
}

export async function getRecordsForSessions(sessionIds: string[]): Promise<AttendanceRecord[]> {
  if (sessionIds.length === 0) return [];
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return [];
    const { data } = await sb.from("care_attendance_records").select("*").in("session_id", sessionIds);
    return (data || []).map((r) => toRecord(r as Record<string, unknown>));
  }
  const db = getCareSqliteDb();
  const placeholders = sessionIds.map(() => "?").join(",");
  return db
    .prepare(`SELECT * FROM care_attendance_records WHERE session_id IN (${placeholders})`)
    .all(...sessionIds)
    .map(toRecord);
}

export async function getSessionDetail(
  user: CareStaffUser,
  sessionId: string
): Promise<{
  session: AttendanceSession;
  participants: CareParticipant[];
  records: AttendanceRecord[];
  holidays: CareHoliday[];
  summary: ReturnType<typeof computeAttendanceSummary>;
} | null> {
  const session = await getSessionRowById(sessionId);
  if (!session) return null;

  const allowed = await userCanAccessProgrammeOrGroup(user, session.programme_id, session.group_id);
  if (!allowed) return null;

  const allProgrammeParticipants = await listParticipants(user, {
    programme_id: session.programme_id,
    group_id: session.group_id || undefined,
    status: "all",
  });

  const eligibleParticipants = allProgrammeParticipants.filter(
    (p) =>
      p.participant_type === session.participant_category &&
      isParticipantEligibleOnDate(p, session.session_date) &&
      (p.enrolment_status === "active" || Boolean(p.archived_at && p.archived_at.slice(0, 10) >= session.session_date))
  );

  const records = await getRecordsForSessions([session.id]);
  const holidays = await listHolidays({
    from: session.session_date,
    to: session.session_date,
    programmeId: session.programme_id,
  });
  const settings = await getAttendanceSettings();

  // Merge unmarked placeholders in memory for UI display when records haven't been saved yet
  const recordByPartId = new Map(records.map((r) => [r.participant_id, r]));
  const effectiveRecords: AttendanceRecord[] = eligibleParticipants.map((p) => {
    const existing = recordByPartId.get(p.id);
    if (existing) return existing;
    return {
      id: `pending-${session.id}-${p.id}`,
      session_id: session.id,
      participant_id: p.id,
      status: "unmarked",
      check_in_time: null,
      check_out_time: null,
      is_late_arrival: false,
      is_early_departure: false,
      duration_minutes: null,
      reason: null,
      recording_method: "manual",
      recorded_by: null,
      recorded_at: session.created_at,
      updated_by: null,
      updated_at: session.updated_at,
      version: 0,
    };
  });

  // Also preserve any existing records whose participant may have been archived later
  const eligibleIdSet = new Set(eligibleParticipants.map((p) => p.id));
  for (const r of records) {
    if (!eligibleIdSet.has(r.participant_id)) {
      effectiveRecords.push(r);
    }
  }

  const sessMap = new Map([[session.id, { status: session.status }]]);
  const summary = computeAttendanceSummary(effectiveRecords, sessMap, settings);

  return {
    session,
    participants: eligibleParticipants,
    records: effectiveRecords,
    holidays,
    summary,
  };
}

export async function createAttendanceSession(
  actor: CareStaffUser,
  input: {
    title: string;
    session_type: SessionType;
    programme_id: string;
    group_id?: string | null;
    session_date: string;
    scheduled_start_time?: string | null;
    scheduled_end_time?: string | null;
    requires_time_tracking?: boolean;
    status?: Extract<SessionStatus, "draft" | "open">;
    event_reference_id?: string | null;
    event_title?: string | null;
    expected_count?: number | null;
    notes?: string | null;
  }
): Promise<AttendanceSession> {
  const allowed = await userCanAccessProgrammeOrGroup(actor, input.programme_id, input.group_id);
  if (!allowed) {
    throw new Error("Access denied: you are not assigned to this programme or group.");
  }

  const programmes = await listProgrammes(true);
  const prog = programmes.find((p) => p.id === input.programme_id);
  if (!prog) throw new Error("Selected programme does not exist.");

  const id = `sess-${crypto.randomUUID().slice(0, 10)}`;
  const dateCompact = input.session_date.replace(/-/g, "");
  const sessionCode = `SES-${dateCompact}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const now = new Date().toISOString();
  const initialStatus: SessionStatus = input.status || "open";
  const requiresTimeTracking = input.requires_time_tracking ?? prog.requires_check_in_out;
  const startTime = input.scheduled_start_time || prog.default_start_time || null;
  const endTime = input.scheduled_end_time || prog.default_end_time || null;

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data, error } = await sb
      .from("care_attendance_sessions")
      .insert({
        id,
        session_code: sessionCode,
        title: input.title.trim(),
        session_type: input.session_type,
        participant_category: prog.participant_category,
        programme_id: input.programme_id,
        group_id: input.group_id || null,
        session_date: input.session_date,
        scheduled_start_time: startTime,
        scheduled_end_time: endTime,
        requires_time_tracking: requiresTimeTracking,
        status: initialStatus,
        event_reference_id: input.event_reference_id?.trim() || null,
        event_title: input.event_title?.trim() || null,
        expected_count: input.expected_count ?? null,
        notes: input.notes?.trim() || null,
        version: 1,
        created_by: actor.id,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single();
    if (error) {
      if (error.message.includes("duplicate") || error.message.includes("unique")) {
        throw new Error("A matching attendance session already exists for this programme, group, date, and title.");
      }
      throw new Error(error.message);
    }
    const created = toSession(data as Record<string, unknown>);
    await recordCareAuditEvent({
      actor,
      action: "SESSION_CREATED",
      entityType: "attendance_session",
      entityId: created.id,
      newValue: { session_code: created.session_code, session_date: created.session_date, status: created.status },
    });
    return created;
  }

  const db = getCareSqliteDb();
  try {
    db.prepare(`
      INSERT INTO care_attendance_sessions (
        id, session_code, title, session_type, participant_category, programme_id, group_id,
        session_date, scheduled_start_time, scheduled_end_time, requires_time_tracking, status,
        event_reference_id, event_title, expected_count, notes, version, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `).run(
      id,
      sessionCode,
      input.title.trim(),
      input.session_type,
      prog.participant_category,
      input.programme_id,
      input.group_id || null,
      input.session_date,
      startTime,
      endTime,
      requiresTimeTracking ? 1 : 0,
      initialStatus,
      input.event_reference_id?.trim() || null,
      input.event_title?.trim() || null,
      input.expected_count ?? null,
      input.notes?.trim() || null,
      actor.id,
      now,
      now
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes("UNIQUE")) {
      throw new Error("A matching attendance session already exists for this programme, group, date, and title.");
    }
    throw err;
  }

  const created = toSession(db.prepare("SELECT * FROM care_attendance_sessions WHERE id = ?").get(id)!);
  await recordCareAuditEvent({
    actor,
    action: "SESSION_CREATED",
    entityType: "attendance_session",
    entityId: created.id,
    newValue: { session_code: created.session_code, session_date: created.session_date, status: created.status },
  });
  return created;
}

export interface BatchAttendanceEntry {
  participant_id: string;
  status: AttendanceStatus;
  check_in_time?: string | null;
  check_out_time?: string | null;
  reason?: string | null;
  recording_method?: RecordingMethod;
}

export async function saveAttendanceBatch(
  actor: CareStaffUser,
  sessionId: string,
  entries: BatchAttendanceEntry[],
  expectedVersion?: number
): Promise<{ session: AttendanceSession; savedCount: number }> {
  const session = await getSessionRowById(sessionId);
  if (!session) throw new Error("Attendance session not found.");

  const allowed = await userCanAccessProgrammeOrGroup(actor, session.programme_id, session.group_id);
  if (!allowed) throw new Error("Access denied: you are not assigned to this programme or group.");

  if (session.status === "finalised") {
    throw new Error("CONFLICT: Finalised attendance records are locked. Use the controlled correction process or reopen the session.");
  }

  if (session.status === "submitted" || session.status === "reviewed") {
    if (!hasCarePermission(actor.role, "review_attendance")) {
      throw new Error("CONFLICT: This session has been submitted. Use the correction request process to propose changes.");
    }
  }

  if (expectedVersion !== undefined && session.version !== expectedVersion) {
    throw new Error("CONFLICT: Attendance session was modified by another staff member. Refresh and try again.");
  }

  const programmes = await listProgrammes(true);
  const prog = programmes.find((p) => p.id === session.programme_id);
  const graceMinutes = prog?.grace_period_minutes ?? 15;
  const now = new Date().toISOString();

  // Deduplicate entries by participant_id (last entry in batch wins cleanly)
  const deduped = new Map<string, BatchAttendanceEntry>();
  for (const item of entries) {
    deduped.set(item.participant_id, item);
  }
  const uniqueEntries = Array.from(deduped.values());

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const rowsToUpsert = uniqueEntries.map((item) => {
      const flags = computeTimeTrackingFlags({
        checkInTime: item.check_in_time,
        checkOutTime: item.check_out_time,
        scheduledStartTime: session.scheduled_start_time,
        scheduledEndTime: session.scheduled_end_time,
        gracePeriodMinutes: graceMinutes,
      });
      return {
        session_id: sessionId,
        participant_id: item.participant_id,
        status: item.status,
        check_in_time: item.check_in_time || null,
        check_out_time: item.check_out_time || null,
        is_late_arrival: item.status === "late" || flags.isLateArrival,
        is_early_departure: flags.isEarlyDeparture,
        duration_minutes: flags.durationMinutes,
        reason: item.reason?.trim() || null,
        recording_method: item.recording_method || "manual",
        recorded_by: actor.id,
        recorded_at: now,
        updated_by: actor.id,
        updated_at: now,
      };
    });

    const { error } = await sb
      .from("care_attendance_records")
      .upsert(rowsToUpsert, { onConflict: "session_id,participant_id" });
    if (error) throw new Error(error.message);

    const { data: updatedSess, error: sessErr } = await sb
      .from("care_attendance_sessions")
      .update({
        status: session.status === "draft" ? "open" : session.status,
        version: session.version + 1,
        updated_at: now,
      })
      .eq("id", sessionId)
      .eq("version", session.version)
      .select()
      .single();
    if (sessErr || !updatedSess) {
      throw new Error("CONFLICT: Concurrent modification detected while saving attendance.");
    }

    await recordCareAuditEvent({
      actor,
      action: "ATTENDANCE_SAVED",
      entityType: "attendance_session",
      entityId: sessionId,
      newValue: { savedCount: uniqueEntries.length, version: session.version + 1 },
    });
    return { session: toSession(updatedSess as Record<string, unknown>), savedCount: uniqueEntries.length };
  }

  const db = getCareSqliteDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const freshRow = db.prepare("SELECT * FROM care_attendance_sessions WHERE id = ?").get(sessionId);
    if (!freshRow) throw new Error("Attendance session not found.");
    const freshSess = toSession(freshRow);
    if (freshSess.status === "finalised") {
      throw new Error("CONFLICT: Finalised attendance records are locked.");
    }
    if (expectedVersion !== undefined && freshSess.version !== expectedVersion) {
      throw new Error("CONFLICT: Attendance session was modified by another staff member.");
    }

    const upsertStmt = db.prepare(`
      INSERT INTO care_attendance_records (
        id, session_id, participant_id, status, check_in_time, check_out_time,
        is_late_arrival, is_early_departure, duration_minutes, reason,
        recording_method, recorded_by, recorded_at, updated_by, updated_at, version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(session_id, participant_id) DO UPDATE SET
        status = excluded.status,
        check_in_time = excluded.check_in_time,
        check_out_time = excluded.check_out_time,
        is_late_arrival = excluded.is_late_arrival,
        is_early_departure = excluded.is_early_departure,
        duration_minutes = excluded.duration_minutes,
        reason = excluded.reason,
        recording_method = excluded.recording_method,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at,
        version = care_attendance_records.version + 1
    `);

    for (const item of uniqueEntries) {
      const partRow = db.prepare("SELECT joining_date, archived_at, enrolment_status FROM care_participants WHERE id = ?").get(item.participant_id);
      if (!partRow) {
        throw new Error(`Participant ${item.participant_id} does not exist.`);
      }
      if (
        !isParticipantEligibleOnDate(
          {
            joining_date: String(partRow.joining_date).slice(0, 10),
            archived_at: partRow.archived_at ? String(partRow.archived_at) : null,
            enrolment_status: partRow.enrolment_status as CareParticipant["enrolment_status"],
          },
          freshSess.session_date
        )
      ) {
        throw new Error("Participant enrolment window does not cover this session date.");
      }

      const flags = computeTimeTrackingFlags({
        checkInTime: item.check_in_time,
        checkOutTime: item.check_out_time,
        scheduledStartTime: freshSess.scheduled_start_time,
        scheduledEndTime: freshSess.scheduled_end_time,
        gracePeriodMinutes: graceMinutes,
      });

      upsertStmt.run(
        `rec-${crypto.randomUUID().slice(0, 10)}`,
        sessionId,
        item.participant_id,
        item.status,
        item.check_in_time || null,
        item.check_out_time || null,
        item.status === "late" || flags.isLateArrival ? 1 : 0,
        flags.isEarlyDeparture ? 1 : 0,
        flags.durationMinutes,
        item.reason?.trim() || null,
        item.recording_method || "manual",
        actor.id,
        now,
        actor.id,
        now
      );
    }

    const nextStatus = freshSess.status === "draft" ? "open" : freshSess.status;
    db.prepare(`
      UPDATE care_attendance_sessions
      SET status = ?, version = version + 1, updated_at = ?
      WHERE id = ?
    `).run(nextStatus, now, sessionId);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const updated = toSession(db.prepare("SELECT * FROM care_attendance_sessions WHERE id = ?").get(sessionId)!);
  await recordCareAuditEvent({
    actor,
    action: "ATTENDANCE_SAVED",
    entityType: "attendance_session",
    entityId: sessionId,
    newValue: { savedCount: uniqueEntries.length, version: updated.version },
  });
  return { session: updated, savedCount: uniqueEntries.length };
}

export async function transitionSessionWorkflow(
  actor: CareStaffUser,
  sessionId: string,
  targetStatus: SessionStatus,
  reason?: string
): Promise<AttendanceSession> {
  const session = await getSessionRowById(sessionId);
  if (!session) throw new Error("Attendance session not found.");

  const allowedScope = await userCanAccessProgrammeOrGroup(actor, session.programme_id, session.group_id);
  if (!allowedScope) throw new Error("Access denied: outside assigned programme scope.");

  if (!canTransitionSessionStatus(actor.role, session.status, targetStatus)) {
    throw new Error(`Role '${actor.role}' cannot transition session from '${session.status}' to '${targetStatus}'.`);
  }

  if (session.status === "finalised" && targetStatus === "open" && (!reason || reason.trim().length < 5)) {
    throw new Error("A reason (at least 5 characters) is required to reopen a finalised session.");
  }

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: targetStatus,
    version: session.version + 1,
    updated_at: now,
  };
  if (targetStatus === "submitted") {
    patch.submitted_by = actor.id;
    patch.submitted_at = now;
  } else if (targetStatus === "reviewed") {
    patch.reviewed_by = actor.id;
    patch.reviewed_at = now;
  } else if (targetStatus === "finalised") {
    patch.finalised_by = actor.id;
    patch.finalised_at = now;
  } else if (session.status === "finalised" && targetStatus === "open") {
    patch.reopened_by = actor.id;
    patch.reopened_at = now;
    patch.reopen_reason = reason?.trim() || null;
  }

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data, error } = await sb
      .from("care_attendance_sessions")
      .update(patch)
      .eq("id", sessionId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const updated = toSession(data as Record<string, unknown>);
    await recordCareAuditEvent({
      actor,
      action: targetStatus === "finalised" ? "SESSION_FINALISED" : session.status === "finalised" ? "SESSION_REOPENED" : `SESSION_${targetStatus.toUpperCase()}`,
      entityType: "attendance_session",
      entityId: sessionId,
      previousValue: { status: session.status },
      newValue: { status: targetStatus },
      reason: reason || null,
    });
    return updated;
  }

  const db = getCareSqliteDb();
  const keys = Object.keys(patch);
  const assignments = keys.map((k) => `${k} = ?`).join(", ");
  const values = keys.map((k) => patch[k]);
  db.prepare(`UPDATE care_attendance_sessions SET ${assignments} WHERE id = ?`).run(...values, sessionId);

  const updated = toSession(db.prepare("SELECT * FROM care_attendance_sessions WHERE id = ?").get(sessionId)!);
  await recordCareAuditEvent({
    actor,
    action: targetStatus === "finalised" ? "SESSION_FINALISED" : session.status === "finalised" ? "SESSION_REOPENED" : `SESSION_${targetStatus.toUpperCase()}`,
    entityType: "attendance_session",
    entityId: sessionId,
    previousValue: { status: session.status },
    newValue: { status: targetStatus },
    reason: reason || null,
  });
  return updated;
}

export async function createOrApplyCorrection(
  actor: CareStaffUser,
  input: {
    session_id: string;
    participant_id: string;
    new_status: AttendanceStatus;
    new_check_in?: string | null;
    new_check_out?: string | null;
    reason: string;
  }
): Promise<AttendanceCorrection> {
  const session = await getSessionRowById(input.session_id);
  if (!session) throw new Error("Attendance session not found.");

  const allowedScope = await userCanAccessProgrammeOrGroup(actor, session.programme_id, session.group_id);
  if (!allowedScope) throw new Error("Access denied: outside assigned programme scope.");

  if (input.reason.trim().length < 5) {
    throw new Error("Correction reason must be at least 5 characters.");
  }

  const canDirectApprove = hasCarePermission(actor.role, "approve_correction");
  const canRequest = hasCarePermission(actor.role, "request_correction");
  if (!canDirectApprove && !canRequest) {
    throw new Error("Access denied: your role cannot request or apply attendance corrections.");
  }

  const now = new Date().toISOString();
  const correctionId = `cor-${crypto.randomUUID().slice(0, 10)}`;
  const programmes = await listProgrammes(true);
  const prog = programmes.find((p) => p.id === session.programme_id);
  const graceMinutes = prog?.grace_period_minutes ?? 15;

  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data: existingRec } = await sb
      .from("care_attendance_records")
      .select("*")
      .eq("session_id", input.session_id)
      .eq("participant_id", input.participant_id)
      .maybeSingle();

    let recId = existingRec?.id ? String(existingRec.id) : null;
    const prevStatus: AttendanceStatus = existingRec ? (existingRec.status as AttendanceStatus) : "unmarked";
    const prevIn = existingRec?.check_in_time ? String(existingRec.check_in_time) : null;
    const prevOut = existingRec?.check_out_time ? String(existingRec.check_out_time) : null;

    if (!recId) {
      const { data: insertedRec, error: insErr } = await sb
        .from("care_attendance_records")
        .insert({
          id: `rec-${crypto.randomUUID().slice(0, 10)}`,
          session_id: input.session_id,
          participant_id: input.participant_id,
          status: prevStatus,
          recorded_by: actor.id,
          recorded_at: now,
          updated_by: actor.id,
          updated_at: now,
        })
        .select()
        .single();
      if (insErr || !insertedRec) throw new Error(insErr?.message || "Failed to initialize record for correction.");
      recId = String(insertedRec.id);
    }

    const corrStatus: AttendanceCorrection["correction_status"] = canDirectApprove ? "applied" : "pending_review";
    const { data: corrData, error: corrErr } = await sb
      .from("care_attendance_corrections")
      .insert({
        id: correctionId,
        attendance_record_id: recId,
        session_id: input.session_id,
        participant_id: input.participant_id,
        previous_status: prevStatus,
        new_status: input.new_status,
        previous_check_in: prevIn,
        new_check_in: input.new_check_in ?? prevIn,
        previous_check_out: prevOut,
        new_check_out: input.new_check_out ?? prevOut,
        reason: input.reason.trim(),
        correction_status: corrStatus,
        requested_by: actor.id,
        approved_by: canDirectApprove ? actor.id : null,
        created_at: now,
        reviewed_at: canDirectApprove ? now : null,
      })
      .select()
      .single();
    if (corrErr) throw new Error(corrErr.message);

    if (canDirectApprove) {
      const nextIn = input.new_check_in !== undefined ? input.new_check_in : prevIn;
      const nextOut = input.new_check_out !== undefined ? input.new_check_out : prevOut;
      const flags = computeTimeTrackingFlags({
        checkInTime: nextIn,
        checkOutTime: nextOut,
        scheduledStartTime: session.scheduled_start_time,
        scheduledEndTime: session.scheduled_end_time,
        gracePeriodMinutes: graceMinutes,
      });
      await sb.from("care_attendance_records").update({
        status: input.new_status,
        check_in_time: nextIn,
        check_out_time: nextOut,
        is_late_arrival: input.new_status === "late" || flags.isLateArrival,
        is_early_departure: flags.isEarlyDeparture,
        duration_minutes: flags.durationMinutes,
        reason: input.reason.trim(),
        updated_by: actor.id,
        updated_at: now,
      }).eq("id", recId);
    }

    await recordCareAuditEvent({
      actor,
      action: canDirectApprove ? "ATTENDANCE_CORRECTED" : "CORRECTION_REQUESTED",
      entityType: "attendance_correction",
      entityId: correctionId,
      previousValue: { status: prevStatus, check_in: prevIn, check_out: prevOut },
      newValue: { status: input.new_status, check_in: input.new_check_in ?? prevIn, check_out: input.new_check_out ?? prevOut },
      reason: input.reason.trim(),
    });
    return toCorrection(corrData as Record<string, unknown>);
  }

  const db = getCareSqliteDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    let recRow = db
      .prepare("SELECT * FROM care_attendance_records WHERE session_id = ? AND participant_id = ?")
      .get(input.session_id, input.participant_id);

    const prevStatus: AttendanceStatus = recRow ? (recRow.status as AttendanceStatus) : "unmarked";
    const prevIn = recRow?.check_in_time ? String(recRow.check_in_time) : null;
    const prevOut = recRow?.check_out_time ? String(recRow.check_out_time) : null;

    if (!recRow) {
      const newRecId = `rec-${crypto.randomUUID().slice(0, 10)}`;
      db.prepare(`
        INSERT INTO care_attendance_records (
          id, session_id, participant_id, status, recording_method, recorded_by, recorded_at, updated_by, updated_at, version
        ) VALUES (?, ?, ?, ?, 'manual', ?, ?, ?, ?, 1)
      `).run(newRecId, input.session_id, input.participant_id, prevStatus, actor.id, now, actor.id, now);
      recRow = db.prepare("SELECT * FROM care_attendance_records WHERE id = ?").get(newRecId)!;
    }

    const corrStatus: AttendanceCorrection["correction_status"] = canDirectApprove ? "applied" : "pending_review";
    const nextIn = input.new_check_in !== undefined ? input.new_check_in : prevIn;
    const nextOut = input.new_check_out !== undefined ? input.new_check_out : prevOut;

    db.prepare(`
      INSERT INTO care_attendance_corrections (
        id, attendance_record_id, session_id, participant_id,
        previous_status, new_status, previous_check_in, new_check_in, previous_check_out, new_check_out,
        reason, correction_status, requested_by, approved_by, created_at, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      correctionId,
      String(recRow.id),
      input.session_id,
      input.participant_id,
      prevStatus,
      input.new_status,
      prevIn,
      nextIn,
      prevOut,
      nextOut,
      input.reason.trim(),
      corrStatus,
      actor.id,
      canDirectApprove ? actor.id : null,
      now,
      canDirectApprove ? now : null
    );

    if (canDirectApprove) {
      const flags = computeTimeTrackingFlags({
        checkInTime: nextIn,
        checkOutTime: nextOut,
        scheduledStartTime: session.scheduled_start_time,
        scheduledEndTime: session.scheduled_end_time,
        gracePeriodMinutes: graceMinutes,
      });
      db.prepare(`
        UPDATE care_attendance_records SET
          status = ?, check_in_time = ?, check_out_time = ?,
          is_late_arrival = ?, is_early_departure = ?, duration_minutes = ?,
          reason = ?, updated_by = ?, updated_at = ?, version = version + 1
        WHERE id = ?
      `).run(
        input.new_status,
        nextIn,
        nextOut,
        input.new_status === "late" || flags.isLateArrival ? 1 : 0,
        flags.isEarlyDeparture ? 1 : 0,
        flags.durationMinutes,
        input.reason.trim(),
        actor.id,
        now,
        String(recRow.id)
      );
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const created = toCorrection(db.prepare("SELECT * FROM care_attendance_corrections WHERE id = ?").get(correctionId)!);
  await recordCareAuditEvent({
    actor,
    action: canDirectApprove ? "ATTENDANCE_CORRECTED" : "CORRECTION_REQUESTED",
    entityType: "attendance_correction",
    entityId: correctionId,
    previousValue: { status: created.previous_status },
    newValue: { status: created.new_status },
    reason: created.reason,
  });
  return created;
}

export async function reviewCorrection(
  actor: CareStaffUser,
  correctionId: string,
  decision: "approve" | "reject"
): Promise<AttendanceCorrection> {
  if (!hasCarePermission(actor.role, "approve_correction")) {
    throw new Error("Access denied: you cannot review attendance corrections.");
  }

  const now = new Date().toISOString();
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) throw new Error("Supabase service client unavailable.");
    const { data: corr } = await sb.from("care_attendance_corrections").select("*").eq("id", correctionId).single();
    if (!corr) throw new Error("Correction not found.");
    if (corr.correction_status !== "pending_review") {
      throw new Error("Correction has already been reviewed.");
    }
    const nextStatus = decision === "approve" ? "applied" : "rejected";
    const { data: updated, error } = await sb
      .from("care_attendance_corrections")
      .update({ correction_status: nextStatus, approved_by: actor.id, reviewed_at: now })
      .eq("id", correctionId)
      .select()
      .single();
    if (error) throw new Error(error.message);

    if (decision === "approve") {
      await sb.from("care_attendance_records").update({
        status: corr.new_status,
        check_in_time: corr.new_check_in,
        check_out_time: corr.new_check_out,
        reason: corr.reason,
        updated_by: actor.id,
        updated_at: now,
      }).eq("id", corr.attendance_record_id);
    }
    await recordCareAuditEvent({
      actor,
      action: decision === "approve" ? "CORRECTION_APPROVED" : "CORRECTION_REJECTED",
      entityType: "attendance_correction",
      entityId: correctionId,
      reason: String(corr.reason),
    });
    return toCorrection(updated as Record<string, unknown>);
  }

  const db = getCareSqliteDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const corr = db.prepare("SELECT * FROM care_attendance_corrections WHERE id = ?").get(correctionId);
    if (!corr) throw new Error("Correction not found.");
    if (corr.correction_status !== "pending_review") {
      throw new Error("Correction has already been reviewed.");
    }
    const nextStatus = decision === "approve" ? "applied" : "rejected";
    db.prepare(`
      UPDATE care_attendance_corrections
      SET correction_status = ?, approved_by = ?, reviewed_at = ?
      WHERE id = ?
    `).run(nextStatus, actor.id, now, correctionId);

    if (decision === "approve") {
      db.prepare(`
        UPDATE care_attendance_records
        SET status = ?, check_in_time = ?, check_out_time = ?, reason = ?, updated_by = ?, updated_at = ?, version = version + 1
        WHERE id = ?
      `).run(
        corr.new_status,
        corr.new_check_in ?? null,
        corr.new_check_out ?? null,
        corr.reason,
        actor.id,
        now,
        corr.attendance_record_id
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const updated = toCorrection(db.prepare("SELECT * FROM care_attendance_corrections WHERE id = ?").get(correctionId)!);
  await recordCareAuditEvent({
    actor,
    action: decision === "approve" ? "CORRECTION_APPROVED" : "CORRECTION_REJECTED",
    entityType: "attendance_correction",
    entityId: correctionId,
    reason: updated.reason,
  });
  return updated;
}

export async function listCorrections(
  user: CareStaffUser,
  filters?: { sessionId?: string; status?: AttendanceCorrection["correction_status"] }
): Promise<AttendanceCorrection[]> {
  const scopes = await getAssignedScopesForUser(user);
  const sessions = await listSessions(user);
  const allowedSessionIds = new Set(sessions.map((s) => s.id));

  let rows: Record<string, unknown>[] = [];
  if (resolveCareDriver() === "supabase") {
    const sb = createCareSupabaseServiceClient();
    if (!sb) return [];
    let q = sb.from("care_attendance_corrections").select("*").order("created_at", { ascending: false });
    if (filters?.sessionId) q = q.eq("session_id", filters.sessionId);
    if (filters?.status) q = q.eq("correction_status", filters.status);
    const { data } = await q;
    rows = (data || []) as Record<string, unknown>[];
  } else {
    const db = getCareSqliteDb();
    const clauses: string[] = [];
    const args: unknown[] = [];
    if (filters?.sessionId) {
      clauses.push("session_id = ?");
      args.push(filters.sessionId);
    }
    if (filters?.status) {
      clauses.push("correction_status = ?");
      args.push(filters.status);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    rows = db.prepare(`SELECT * FROM care_attendance_corrections ${where} ORDER BY created_at DESC`).all(...args);
  }

  return rows
    .map(toCorrection)
    .filter((c) => scopes.unrestricted || allowedSessionIds.has(c.session_id));
}

export async function processExternalDeviceCheckIn(
  bearerToken: string,
  payload: ExternalDeviceCheckInPayload
): Promise<ExternalDeviceCheckInResponse> {
  const tokenHash = crypto.createHash("sha256").update(bearerToken).digest("hex");
  const now = new Date().toISOString();
  const hhmm = getCurrentKolkataTimeHHMM();

  const db = getCareSqliteDb();
  if (resolveCareDriver() !== "local_sqlite") {
    throw new Error("External device endpoint is configured via Supabase Edge/RPC in production.");
  }

  const device = db
    .prepare("SELECT * FROM care_external_device_tokens WHERE token_hash = ? AND is_active = 1")
    .get(tokenHash);
  if (!device) {
    throw new Error("UNAUTHORISED: Invalid or inactive device token.");
  }

  const sessionRow = db.prepare("SELECT * FROM care_attendance_sessions WHERE id = ?").get(payload.sessionId);
  if (!sessionRow) throw new Error("Attendance session not found.");
  const session = toSession(sessionRow);
  if (session.programme_id !== String(device.programme_id)) {
    throw new Error("UNAUTHORISED: Device token is not scoped to this programme.");
  }
  if (session.status === "finalised") {
    throw new Error("CONFLICT: Attendance session is finalised.");
  }

  const partRow = db
    .prepare("SELECT * FROM care_participants WHERE external_badge_token = ? AND enrolment_status = 'active'")
    .get(payload.badgeToken);
  if (!partRow) {
    throw new Error("Participant badge token not recognised or inactive.");
  }

  const existing = db
    .prepare("SELECT * FROM care_attendance_records WHERE session_id = ? AND participant_id = ?")
    .get(payload.sessionId, String(partRow.id));

  if (payload.action === "check_in" && existing && existing.check_in_time) {
    return {
      accepted: true,
      duplicateIgnored: true,
      sessionId: payload.sessionId,
      participantCode: String(partRow.participant_code),
      recordedStatus: existing.status as AttendanceStatus,
      checkInTime: String(existing.check_in_time),
      checkOutTime: existing.check_out_time ? String(existing.check_out_time) : null,
      recordedAt: now,
    };
  }

  const nextCheckIn = payload.action === "check_in" ? hhmm : (existing?.check_in_time ? String(existing.check_in_time) : null);
  const nextCheckOut = payload.action === "check_out" ? hhmm : (existing?.check_out_time ? String(existing.check_out_time) : null);
  const flags = computeTimeTrackingFlags({
    checkInTime: nextCheckIn,
    checkOutTime: nextCheckOut,
    scheduledStartTime: session.scheduled_start_time,
    scheduledEndTime: session.scheduled_end_time,
    gracePeriodMinutes: 15,
  });
  const nextStatus: AttendanceStatus = flags.isLateArrival ? "late" : "present";

  db.prepare(`
    INSERT INTO care_attendance_records (
      id, session_id, participant_id, status, check_in_time, check_out_time,
      is_late_arrival, is_early_departure, duration_minutes, recording_method,
      recorded_at, updated_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT(session_id, participant_id) DO UPDATE SET
      status = excluded.status,
      check_in_time = COALESCE(care_attendance_records.check_in_time, excluded.check_in_time),
      check_out_time = excluded.check_out_time,
      is_late_arrival = excluded.is_late_arrival,
      is_early_departure = excluded.is_early_departure,
      duration_minutes = excluded.duration_minutes,
      recording_method = excluded.recording_method,
      updated_at = excluded.updated_at,
      version = care_attendance_records.version + 1
  `).run(
    `rec-${crypto.randomUUID().slice(0, 10)}`,
    payload.sessionId,
    String(partRow.id),
    nextStatus,
    nextCheckIn,
    nextCheckOut,
    flags.isLateArrival ? 1 : 0,
    flags.isEarlyDeparture ? 1 : 0,
    flags.durationMinutes,
    payload.deviceMethod,
    now,
    now
  );

  db.prepare("UPDATE care_external_device_tokens SET last_used_at = ? WHERE id = ?").run(now, String(device.id));
  await recordCareAuditEvent({
    action: "DEVICE_CHECKIN",
    entityType: "attendance_record",
    entityId: `${payload.sessionId}:${String(partRow.participant_code)}`,
    newValue: { method: payload.deviceMethod, action: payload.action, status: nextStatus },
  });

  return {
    accepted: true,
    duplicateIgnored: false,
    sessionId: payload.sessionId,
    participantCode: String(partRow.participant_code),
    recordedStatus: nextStatus,
    checkInTime: nextCheckIn,
    checkOutTime: nextCheckOut,
    recordedAt: now,
  };
}

export async function getTodayKolkataDateSafe(): Promise<string> {
  return getTodayKolkataDate();
}
