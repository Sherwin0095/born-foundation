// ============================================================
// BORN CARE — LOCAL PERSISTENT SQLITE DATABASE (node:sqlite)
// Stored strictly inside gitignored .private/ outside public/.
// Provides ACID server persistence, foreign keys, unique
// attendance constraints, and immutable audit triggers.
// ============================================================

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { addDaysIso, getTodayKolkataDate } from "../timezone";
import type { CareRole } from "../types";

export interface SqliteDatabaseSync {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    get(...params: unknown[]): Record<string, unknown> | undefined;
    all(...params: unknown[]): Record<string, unknown>[];
  };
  close(): void;
}

let dbInstance: SqliteDatabaseSync | null = null;
let initializedPath: string | null = null;

export function getCareSqlitePath(): string {
  const custom = process.env.CARE_SQLITE_PATH;
  if (custom) return path.resolve(custom);
  return path.resolve(process.cwd(), ".private", "born-care.sqlite");
}

export function hashCarePassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyCarePasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function getOrCreateCareBootstrapCredentials(): {
  passwordByEmail: Record<string, string>;
  credentialsFile: string;
} {
  const credPath = path.resolve(process.cwd(), ".private", "care-local-credentials.json");
  const envPass = process.env.BORN_CARE_BOOTSTRAP_PASSWORD;

  if (fs.existsSync(credPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(credPath, "utf-8"));
      if (parsed && typeof parsed.passwordByEmail === "object") {
        return { passwordByEmail: parsed.passwordByEmail, credentialsFile: credPath };
      }
    } catch {
      // Regenerate below
    }
  }

  const genPass = () => envPass || `BornCare#${crypto.randomBytes(8).toString("hex")}!`;
  const passwordByEmail: Record<string, string> = {
    "care-admin@bornfoundation.org": genPass(),
    "care-management@bornfoundation.org": genPass(),
    "care-coordinator@bornfoundation.org": genPass(),
    "care-staff@bornfoundation.org": genPass(),
    "care-auditor@bornfoundation.org": genPass(),
  };

  fs.mkdirSync(path.dirname(credPath), { recursive: true });
  fs.writeFileSync(
    credPath,
    JSON.stringify(
      {
        note: "Local SQLite BORN CARE bootstrap credentials (gitignored; never bundled in client code). Disable offline mode and use Supabase Auth in production.",
        generatedAt: new Date().toISOString(),
        passwordByEmail,
      },
      null,
      2
    ),
    { encoding: "utf-8", mode: 0o600 }
  );

  return { passwordByEmail, credentialsFile: credPath };
}

function createSchema(db: SqliteDatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS care_staff_users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('super_admin', 'management', 'programme_coordinator', 'attendance_staff', 'auditor')),
      phone TEXT,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS care_programmes (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      participant_category TEXT NOT NULL CHECK (participant_category IN ('beneficiary', 'women_participant', 'staff', 'volunteer')),
      requires_check_in_out INTEGER NOT NULL DEFAULT 0,
      default_start_time TEXT,
      default_end_time TEXT,
      grace_period_minutes INTEGER NOT NULL DEFAULT 15,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT REFERENCES care_staff_users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS care_groups (
      id TEXT PRIMARY KEY,
      programme_id TEXT NOT NULL REFERENCES care_programmes(id) ON DELETE RESTRICT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      schedule_note TEXT,
      coordinator_user_id TEXT REFERENCES care_staff_users(id),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS care_staff_assignments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES care_staff_users(id) ON DELETE CASCADE,
      programme_id TEXT NOT NULL REFERENCES care_programmes(id) ON DELETE CASCADE,
      group_id TEXT REFERENCES care_groups(id) ON DELETE CASCADE,
      assignment_role TEXT NOT NULL DEFAULT 'marker',
      is_active INTEGER NOT NULL DEFAULT 1,
      assigned_by TEXT REFERENCES care_staff_users(id),
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS uq_care_assignment_scope
      ON care_staff_assignments(user_id, programme_id, COALESCE(group_id, ''));

    CREATE TABLE IF NOT EXISTS care_participants (
      id TEXT PRIMARY KEY,
      participant_code TEXT UNIQUE NOT NULL,
      participant_type TEXT NOT NULL CHECK (participant_type IN ('beneficiary', 'women_participant', 'staff', 'volunteer')),
      full_name TEXT NOT NULL,
      date_of_birth TEXT,
      gender TEXT,
      joining_date TEXT NOT NULL,
      enrolment_status TEXT NOT NULL DEFAULT 'active' CHECK (enrolment_status IN ('active', 'inactive', 'completed', 'suspended', 'archived')),
      primary_programme_id TEXT NOT NULL REFERENCES care_programmes(id) ON DELETE RESTRICT,
      primary_group_id TEXT REFERENCES care_groups(id) ON DELETE SET NULL,
      photo_storage_key TEXT,
      restricted_notes TEXT,
      guardian_contact_ref TEXT,
      external_badge_token TEXT UNIQUE,
      is_synthetic INTEGER NOT NULL DEFAULT 1,
      created_by TEXT REFERENCES care_staff_users(id),
      archived_by TEXT REFERENCES care_staff_users(id),
      archived_at TEXT,
      archive_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS care_enrolments (
      id TEXT PRIMARY KEY,
      participant_id TEXT NOT NULL REFERENCES care_participants(id) ON DELETE CASCADE,
      programme_id TEXT NOT NULL REFERENCES care_programmes(id) ON DELETE RESTRICT,
      group_id TEXT REFERENCES care_groups(id) ON DELETE SET NULL,
      enrolled_from TEXT NOT NULL,
      enrolled_until TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_by TEXT REFERENCES care_staff_users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS care_holidays (
      id TEXT PRIMARY KEY,
      holiday_date TEXT NOT NULL,
      title TEXT NOT NULL,
      holiday_type TEXT NOT NULL CHECK (holiday_type IN ('public_holiday', 'organisation_holiday', 'centre_closure', 'non_working_day')),
      programme_id TEXT REFERENCES care_programmes(id) ON DELETE CASCADE,
      notes TEXT,
      created_by TEXT REFERENCES care_staff_users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS care_attendance_settings (
      id TEXT PRIMARY KEY DEFAULT 'primary',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      present_counts_as_attended INTEGER NOT NULL DEFAULT 1,
      late_counts_as_attended INTEGER NOT NULL DEFAULT 1,
      late_weight_percent INTEGER NOT NULL DEFAULT 100,
      authorised_leave_mode TEXT NOT NULL DEFAULT 'exclude_from_denominator',
      excused_mode TEXT NOT NULL DEFAULT 'exclude_from_denominator',
      not_applicable_excluded INTEGER NOT NULL DEFAULT 1,
      unmarked_excluded_before_finalise INTEGER NOT NULL DEFAULT 1,
      default_late_threshold_minutes INTEGER NOT NULL DEFAULT 15,
      allow_real_beneficiary_entry INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT REFERENCES care_staff_users(id),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS care_attendance_sessions (
      id TEXT PRIMARY KEY,
      session_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      session_type TEXT NOT NULL CHECK (session_type IN ('daily_attendance', 'morning_session', 'afternoon_session', 'educational_programme', 'workshop', 'community_activity', 'special_event', 'other')),
      participant_category TEXT NOT NULL CHECK (participant_category IN ('beneficiary', 'women_participant', 'staff', 'volunteer')),
      programme_id TEXT NOT NULL REFERENCES care_programmes(id) ON DELETE RESTRICT,
      group_id TEXT REFERENCES care_groups(id) ON DELETE SET NULL,
      session_date TEXT NOT NULL,
      scheduled_start_time TEXT,
      scheduled_end_time TEXT,
      requires_time_tracking INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('draft', 'open', 'submitted', 'reviewed', 'finalised')),
      event_reference_id TEXT,
      event_title TEXT,
      expected_count INTEGER,
      notes TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_by TEXT REFERENCES care_staff_users(id),
      submitted_by TEXT REFERENCES care_staff_users(id),
      submitted_at TEXT,
      reviewed_by TEXT REFERENCES care_staff_users(id),
      reviewed_at TEXT,
      finalised_by TEXT REFERENCES care_staff_users(id),
      finalised_at TEXT,
      reopened_by TEXT REFERENCES care_staff_users(id),
      reopened_at TEXT,
      reopen_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS uq_care_session_slot
      ON care_attendance_sessions(programme_id, COALESCE(group_id, ''), session_date, session_type, title);

    CREATE TABLE IF NOT EXISTS care_attendance_records (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES care_attendance_sessions(id) ON DELETE CASCADE,
      participant_id TEXT NOT NULL REFERENCES care_participants(id) ON DELETE RESTRICT,
      status TEXT NOT NULL DEFAULT 'unmarked' CHECK (status IN ('unmarked', 'present', 'absent', 'late', 'authorised_leave', 'excused', 'not_applicable')),
      check_in_time TEXT,
      check_out_time TEXT,
      is_late_arrival INTEGER NOT NULL DEFAULT 0,
      is_early_departure INTEGER NOT NULL DEFAULT 0,
      duration_minutes INTEGER,
      reason TEXT,
      recording_method TEXT NOT NULL DEFAULT 'manual' CHECK (recording_method IN ('manual', 'bulk', 'qr_ready_interface', 'rfid_ready_interface', 'external_api')),
      recorded_by TEXT REFERENCES care_staff_users(id),
      recorded_at TEXT NOT NULL,
      updated_by TEXT REFERENCES care_staff_users(id),
      updated_at TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      UNIQUE (session_id, participant_id)
    );

    CREATE TABLE IF NOT EXISTS care_attendance_corrections (
      id TEXT PRIMARY KEY,
      attendance_record_id TEXT NOT NULL REFERENCES care_attendance_records(id) ON DELETE CASCADE,
      session_id TEXT NOT NULL REFERENCES care_attendance_sessions(id) ON DELETE CASCADE,
      participant_id TEXT NOT NULL REFERENCES care_participants(id) ON DELETE RESTRICT,
      previous_status TEXT NOT NULL,
      new_status TEXT NOT NULL,
      previous_check_in TEXT,
      new_check_in TEXT,
      previous_check_out TEXT,
      new_check_out TEXT,
      reason TEXT NOT NULL,
      correction_status TEXT NOT NULL DEFAULT 'pending_review' CHECK (correction_status IN ('pending_review', 'approved', 'rejected', 'applied')),
      requested_by TEXT REFERENCES care_staff_users(id),
      approved_by TEXT REFERENCES care_staff_users(id),
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS care_external_device_tokens (
      id TEXT PRIMARY KEY,
      device_name TEXT NOT NULL,
      device_type TEXT NOT NULL CHECK (device_type IN ('qr_scanner', 'rfid_reader', 'other')),
      programme_id TEXT NOT NULL REFERENCES care_programmes(id) ON DELETE CASCADE,
      token_prefix TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      last_used_at TEXT,
      created_by TEXT REFERENCES care_staff_users(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS care_audit_events (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_email TEXT,
      actor_role TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      previous_value TEXT,
      new_value TEXT,
      reason TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TRIGGER IF NOT EXISTS trg_care_audit_no_update
      BEFORE UPDATE ON care_audit_events
      BEGIN
        SELECT RAISE(ABORT, 'Audit events are immutable and cannot be modified.');
      END;

    CREATE TRIGGER IF NOT EXISTS trg_care_audit_no_delete
      BEFORE DELETE ON care_audit_events
      BEGIN
        SELECT RAISE(ABORT, 'Audit events are immutable and cannot be deleted.');
      END;

    CREATE INDEX IF NOT EXISTS idx_sqlite_care_participants ON care_participants(primary_programme_id, enrolment_status);
    CREATE INDEX IF NOT EXISTS idx_sqlite_care_sessions_date ON care_attendance_sessions(session_date DESC, programme_id);
    CREATE INDEX IF NOT EXISTS idx_sqlite_care_records_sess ON care_attendance_records(session_id, status);
    CREATE INDEX IF NOT EXISTS idx_sqlite_care_records_part ON care_attendance_records(participant_id);
    CREATE INDEX IF NOT EXISTS idx_sqlite_care_audit ON care_audit_events(created_at DESC);
  `);
}

function seedIfEmpty(db: SqliteDatabaseSync): void {
  const now = new Date().toISOString();
  const today = getTodayKolkataDate();

  const userCount = Number(db.prepare("SELECT COUNT(*) as c FROM care_staff_users").get()?.c || 0);
  if (userCount === 0) {
    const { passwordByEmail } = getOrCreateCareBootstrapCredentials();
    const accounts: { id: string; email: string; name: string; role: CareRole; phone: string }[] = [
      { id: "care-admin-001", email: "care-admin@bornfoundation.org", name: "Super Administrator", role: "super_admin", phone: "+91 99864 95292" },
      { id: "care-mgmt-001", email: "care-management@bornfoundation.org", name: "Programme Director (Management)", role: "management", phone: "+91 90000 00002" },
      { id: "care-coord-001", email: "care-coordinator@bornfoundation.org", name: "Bengaluru Centre Coordinator", role: "programme_coordinator", phone: "+91 90000 00003" },
      { id: "care-staff-001", email: "care-staff@bornfoundation.org", name: "Centre Attendance Officer", role: "attendance_staff", phone: "+91 90000 00004" },
      { id: "care-audit-001", email: "care-auditor@bornfoundation.org", name: "Independent Compliance Auditor", role: "auditor", phone: "+91 90000 00005" },
    ];
    const insertUser = db.prepare(`
      INSERT INTO care_staff_users (id, email, full_name, role, phone, password_hash, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    for (const acc of accounts) {
      insertUser.run(
        acc.id,
        acc.email,
        acc.name,
        acc.role,
        acc.phone,
        hashCarePassword(passwordByEmail[acc.email]),
        now,
        now
      );
    }
  }

  const settingsCount = Number(db.prepare("SELECT COUNT(*) as c FROM care_attendance_settings").get()?.c || 0);
  if (settingsCount === 0) {
    db.prepare(`
      INSERT INTO care_attendance_settings (
        id, timezone, present_counts_as_attended, late_counts_as_attended, late_weight_percent,
        authorised_leave_mode, excused_mode, not_applicable_excluded, unmarked_excluded_before_finalise,
        default_late_threshold_minutes, allow_real_beneficiary_entry, updated_by, updated_at
      ) VALUES ('primary', 'Asia/Kolkata', 1, 1, 100, 'exclude_from_denominator', 'exclude_from_denominator', 1, 1, 15, 0, 'care-admin-001', ?)
    `).run(now);
  }

  const progCount = Number(db.prepare("SELECT COUNT(*) as c FROM care_programmes").get()?.c || 0);
  if (progCount === 0) {
    const insertProg = db.prepare(`
      INSERT INTO care_programmes (
        id, code, name, category, description, participant_category, requires_check_in_out,
        default_start_time, default_end_time, grace_period_minutes, is_active, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'care-admin-001', ?, ?)
    `);

    const programmes = [
      ["prog-edu-01", "EDU-SUP", "Education & Learning Support", "education", "Daily study assistance, stationery distribution, and guided learning sessions.", "beneficiary", 0, "09:30", "12:30", 15],
      ["prog-cd-01", "CHD-SAF", "Child Development & Safe Spaces", "child_welfare", "Mentorship, creative activities, and nutrition sessions with time tracking.", "beneficiary", 1, "14:00", "17:00", 15],
      ["prog-wdp-01", "WDP-COM", "Women & Community Development", "women_development", "Women's self-help group dialogue, livelihood skill workshops, and family outreach.", "women_participant", 1, "10:30", "13:00", 15],
      ["prog-stf-01", "STF-OPS", "Staff Daily Operations", "staff_operations", "Centre staff daily operational presence and shift check-in records.", "staff", 1, "09:30", "17:30", 15],
      ["prog-vol-01", "VOL-PRT", "Volunteer Participation", "volunteer_operations", "Screened community volunteers supporting sessions and events.", "volunteer", 1, "09:30", "13:00", 15],
    ] as const;

    for (const p of programmes) {
      insertProg.run(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9], now, now);
    }

    const insertGroup = db.prepare(`
      INSERT INTO care_groups (id, programme_id, code, name, schedule_note, coordinator_user_id, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'care-coord-001', 1, ?, ?)
    `);
    const groups = [
      ["grp-edu-a", "prog-edu-01", "EDU-A", "Primary Learning Batch A", "Monday to Saturday, 09:30–12:30 IST"],
      ["grp-edu-b", "prog-edu-01", "EDU-B", "Upper Primary Batch B", "Monday to Saturday, 09:30–12:30 IST"],
      ["grp-cd-1", "prog-cd-01", "CD-MORN", "Shanthinagar Safe Space Cohort", "Monday to Friday, 14:00–17:00 IST"],
      ["grp-wdp-1", "prog-wdp-01", "WDP-SHG", "Langford Road Women's Circle", "Tuesday, Thursday & Saturday, 10:30–13:00 IST"],
      ["grp-stf-1", "prog-stf-01", "STF-BLR", "Bengaluru Secretariat & Field Staff", "Working days, 09:30–17:30 IST"],
      ["grp-vol-1", "prog-vol-01", "VOL-BLR", "Screened Bengaluru Volunteers", "Scheduled session basis"],
    ] as const;
    for (const g of groups) {
      insertGroup.run(g[0], g[1], g[2], g[3], g[4], now, now);
    }

    // Scope assignments: Coordinator oversees Education, Child Development, Women Dev; Attendance Staff ONLY assigned to Education
    const insertAssign = db.prepare(`
      INSERT INTO care_staff_assignments (id, user_id, programme_id, group_id, assignment_role, is_active, assigned_by, created_at)
      VALUES (?, ?, ?, ?, ?, 1, 'care-admin-001', ?)
    `);
    insertAssign.run("asg-1", "care-coord-001", "prog-edu-01", null, "coordinator", now);
    insertAssign.run("asg-2", "care-coord-001", "prog-cd-01", null, "coordinator", now);
    insertAssign.run("asg-3", "care-coord-001", "prog-wdp-01", null, "coordinator", now);
    insertAssign.run("asg-4", "care-staff-001", "prog-edu-01", "grp-edu-a", "marker", now);
    insertAssign.run("asg-5", "care-staff-001", "prog-edu-01", "grp-edu-b", "marker", now);
  }

  // Seed synthetic participants, holidays, and 3 days of synthetic sessions
  const partCount = Number(db.prepare("SELECT COUNT(*) as c FROM care_participants").get()?.c || 0);
  if (partCount === 0) {
    const joinedEarliest = addDaysIso(today, -60);
    const insertParticipant = db.prepare(`
      INSERT INTO care_participants (
        id, participant_code, participant_type, full_name, date_of_birth, gender, joining_date,
        enrolment_status, primary_programme_id, primary_group_id, restricted_notes, guardian_contact_ref,
        external_badge_token, is_synthetic, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, 1, 'care-admin-001', ?, ?)
    `);
    const insertEnrolment = db.prepare(`
      INSERT INTO care_enrolments (id, participant_id, programme_id, group_id, enrolled_from, status, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'active', 'care-admin-001', ?, ?)
    `);

    const syntheticParticipants = [
      // Education Batch A (beneficiaries)
      ["part-ben-01", "BF-BEN-2026-0001", "beneficiary", "Aarav Kumar (Synthetic)", "2016-04-12", "Male", joinedEarliest, "prog-edu-01", "grp-edu-a", "Synthetic test record for Primary Batch A.", "Guardian Ref #SYN-01"],
      ["part-ben-02", "BF-BEN-2026-0002", "beneficiary", "Ananya Nair (Synthetic)", "2015-09-18", "Female", joinedEarliest, "prog-edu-01", "grp-edu-a", "Synthetic test record for Primary Batch A.", "Guardian Ref #SYN-02"],
      ["part-ben-03", "BF-BEN-2026-0003", "beneficiary", "Rohan Gowda (Synthetic)", "2016-01-25", "Male", joinedEarliest, "prog-edu-01", "grp-edu-a", "Synthetic test record for Primary Batch A.", "Guardian Ref #SYN-03"],
      ["part-ben-04", "BF-BEN-2026-0004", "beneficiary", "Meera Krishnan (Synthetic)", "2015-11-04", "Female", joinedEarliest, "prog-edu-01", "grp-edu-a", "Synthetic test record for Primary Batch A.", "Guardian Ref #SYN-04"],
      // Education Batch B (beneficiaries)
      ["part-ben-05", "BF-BEN-2026-0005", "beneficiary", "Karthik Rao (Synthetic)", "2013-07-19", "Male", joinedEarliest, "prog-edu-01", "grp-edu-b", "Synthetic test record for Upper Primary Batch B.", "Guardian Ref #SYN-05"],
      ["part-ben-06", "BF-BEN-2026-0006", "beneficiary", "Divya Shetty (Synthetic)", "2013-03-08", "Female", joinedEarliest, "prog-edu-01", "grp-edu-b", "Synthetic test record for Upper Primary Batch B.", "Guardian Ref #SYN-06"],
      // Child Development Safe Spaces
      ["part-ben-07", "BF-BEN-2026-0007", "beneficiary", "Vikram Das (Synthetic)", "2014-05-22", "Male", joinedEarliest, "prog-cd-01", "grp-cd-1", "Synthetic test record for Safe Spaces cohort.", "Guardian Ref #SYN-07"],
      ["part-ben-08", "BF-BEN-2026-0008", "beneficiary", "Priya Menon (Synthetic)", "2014-10-14", "Female", joinedEarliest, "prog-cd-01", "grp-cd-1", "Synthetic test record for Safe Spaces cohort.", "Guardian Ref #SYN-08"],
      // Women Development Participants
      ["part-wdp-01", "BF-WDP-2026-0001", "women_participant", "Lakshmi Devi (Synthetic)", "1991-06-11", "Female", joinedEarliest, "prog-wdp-01", "grp-wdp-1", "Synthetic women's circle participant.", null],
      ["part-wdp-02", "BF-WDP-2026-0002", "women_participant", "Kavitha Ramesh (Synthetic)", "1988-02-17", "Female", joinedEarliest, "prog-wdp-01", "grp-wdp-1", "Synthetic women's circle participant.", null],
      // Staff
      ["part-stf-01", "BF-STF-2026-0001", "staff", "Suresh Babu (Synthetic Staff)", "1986-08-05", "Male", joinedEarliest, "prog-stf-01", "grp-stf-1", null, null],
      ["part-stf-02", "BF-STF-2026-0002", "staff", "Deepa Hegde (Synthetic Staff)", "1990-12-09", "Female", joinedEarliest, "prog-stf-01", "grp-stf-1", null, null],
      // Volunteers
      ["part-vol-01", "BF-VOL-2026-0001", "volunteer", "Nikhil Verma (Synthetic Volunteer)", "1996-04-02", "Male", joinedEarliest, "prog-vol-01", "grp-vol-1", "Screened synthetic volunteer.", null],
      ["part-vol-02", "BF-VOL-2026-0002", "volunteer", "Shalini Iyer (Synthetic Volunteer)", "1995-09-29", "Female", joinedEarliest, "prog-vol-01", "grp-vol-1", "Screened synthetic volunteer.", null],
    ] as const;

    for (const p of syntheticParticipants) {
      const badgeToken = `BC-${crypto.randomBytes(8).toString("hex")}`;
      insertParticipant.run(
        p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9], p[10], badgeToken, now, now
      );
      insertEnrolment.run(`enr-${p[0]}`, p[0], p[7], p[8], p[6], now, now);
    }

    // Holidays
    const insertHoliday = db.prepare(`
      INSERT INTO care_holidays (id, holiday_date, title, holiday_type, programme_id, notes, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, null, ?, 'care-admin-001', ?, ?)
    `);
    insertHoliday.run("hol-rep", `${today.slice(0, 4)}-01-26`, "Republic Day", "public_holiday", "National holiday — all centres closed", now, now);
    insertHoliday.run("hol-ind", `${today.slice(0, 4)}-08-15`, "Independence Day", "public_holiday", "National holiday — community flag observance only", now, now);
    insertHoliday.run("hol-gandhi", `${today.slice(0, 4)}-10-02`, "Gandhi Jayanti", "public_holiday", "National holiday", now, now);
    insertHoliday.run("hol-kar", `${today.slice(0, 4)}-11-01`, "Karnataka Rajyotsava", "public_holiday", "State holiday", now, now);

    // Seed 2 historical finalised sessions & 1 open session for yesterday/today so charts and workflows have real DB data
    const twoDaysAgo = addDaysIso(today, -2);
    const yesterday = addDaysIso(today, -1);

    const insertSess = db.prepare(`
      INSERT INTO care_attendance_sessions (
        id, session_code, title, session_type, participant_category, programme_id, group_id,
        session_date, scheduled_start_time, scheduled_end_time, requires_time_tracking, status,
        created_by, submitted_by, submitted_at, reviewed_by, reviewed_at, finalised_by, finalised_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'care-coord-001', ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertRec = db.prepare(`
      INSERT INTO care_attendance_records (
        id, session_id, participant_id, status, check_in_time, check_out_time, is_late_arrival,
        is_early_departure, duration_minutes, reason, recording_method, recorded_by, recorded_at, updated_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', 'care-staff-001', ?, 'care-staff-001', ?)
    `);

    insertSess.run(
      "sess-seed-1", "SES-SEED-001", "Primary Learning Batch A — Morning Session", "morning_session", "beneficiary",
      "prog-edu-01", "grp-edu-a", twoDaysAgo, "09:30", "12:30", 0, "finalised",
      "care-staff-001", now, "care-coord-001", now, "care-coord-001", now, now, now
    );
    insertRec.run("rec-s1-1", "sess-seed-1", "part-ben-01", "present", null, null, 0, 0, null, null, now, now);
    insertRec.run("rec-s1-2", "sess-seed-1", "part-ben-02", "present", null, null, 0, 0, null, null, now, now);
    insertRec.run("rec-s1-3", "sess-seed-1", "part-ben-03", "absent", null, null, 0, 0, null, "Family travel", now, now);
    insertRec.run("rec-s1-4", "sess-seed-1", "part-ben-04", "authorised_leave", null, null, 0, 0, null, "Medical appointment", now, now);

    insertSess.run(
      "sess-seed-2", "SES-SEED-002", "Primary Learning Batch A — Morning Session", "morning_session", "beneficiary",
      "prog-edu-01", "grp-edu-a", yesterday, "09:30", "12:30", 0, "finalised",
      "care-staff-001", now, "care-coord-001", now, "care-coord-001", now, now, now
    );
    insertRec.run("rec-s2-1", "sess-seed-2", "part-ben-01", "present", null, null, 0, 0, null, null, now, now);
    insertRec.run("rec-s2-2", "sess-seed-2", "part-ben-02", "late", null, null, 1, 0, null, "Bus delay", now, now);
    insertRec.run("rec-s2-3", "sess-seed-2", "part-ben-03", "present", null, null, 0, 0, null, null, now, now);
    insertRec.run("rec-s2-4", "sess-seed-2", "part-ben-04", "present", null, null, 0, 0, null, null, now, now);

    // Child Development session yesterday (time-tracked)
    insertSess.run(
      "sess-seed-3", "SES-SEED-003", "Shanthinagar Safe Space Cohort", "afternoon_session", "beneficiary",
      "prog-cd-01", "grp-cd-1", yesterday, "14:00", "17:00", 1, "submitted",
      "care-coord-001", now, null, null, null, null, now, now
    );
    insertRec.run("rec-s3-1", "sess-seed-3", "part-ben-07", "present", "14:05", "17:00", 0, 0, 175, null, now, now);
    insertRec.run("rec-s3-2", "sess-seed-3", "part-ben-08", "late", "14:25", "17:00", 1, 0, 155, "Arrived after school bus", now, now);

    // Baseline Audit Entry
    db.prepare(`
      INSERT INTO care_audit_events (id, actor_id, actor_email, actor_role, action, entity_type, entity_id, reason, created_at)
      VALUES ('audit-seed-001', 'care-admin-001', 'care-admin@bornfoundation.org', 'super_admin', 'SYSTEM_INITIALISED', 'system', 'born-care', 'Initialised BORN CARE SQLite database with synthetic test dataset', ?)
    `).run(now);
  }
}

export function getCareSqliteDb(): SqliteDatabaseSync {
  const dbPath = getCareSqlitePath();
  if (dbInstance && initializedPath === dbPath) {
    return dbInstance;
  }
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const getBuiltin = (process as unknown as { getBuiltinModule?: (name: string) => unknown })
    .getBuiltinModule;
  const sqliteMod = (getBuiltin ? getBuiltin("node:sqlite") : null) as {
    DatabaseSync: new (path: string) => SqliteDatabaseSync;
  } | null;
  if (!sqliteMod?.DatabaseSync) {
    throw new Error("Node.js built-in sqlite module is unavailable (requires Node.js 22.5+).");
  }
  const db = new sqliteMod.DatabaseSync(dbPath);
  createSchema(db);
  seedIfEmpty(db);
  dbInstance = db;
  initializedPath = dbPath;
  return db;
}

export function closeCareSqliteDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    initializedPath = null;
  }
}
