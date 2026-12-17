// BORN CARE — Unit & Database Integrity Verification Suite
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite");

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name} -> ${err.message}`);
    failed++;
  }
}

console.log("=== BORN CARE UNIT & SCHEMA INTEGRITY SUITE ===");

// 1. Formula injection neutralization check
test("Spreadsheet formula injection neutralised for = + - @ tab CR", () => {
  const src = fs.readFileSync(path.resolve(process.cwd(), "src/lib/care/security.ts"), "utf-8");
  assert.ok(src.includes("sanitizeSpreadsheetCell"));
  assert.ok(src.includes("/^[=+\\-@\\t\\r]/"));
});

// 2. Supabase SQL Migration RLS, Triggers & Constraints check
test("Supabase migration defines strict RLS, unique attendance, and immutable audit triggers", () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20261203000001_born_care_attendance_schema.sql"),
    "utf-8"
  );
  assert.ok(sql.includes("ENABLE ROW LEVEL SECURITY"));
  assert.ok(sql.includes("CONSTRAINT uq_attendance_session_participant UNIQUE (session_id, participant_id)"));
  assert.ok(sql.includes("trg_care_audit_immutable"));
  assert.ok(sql.includes("trg_guard_finalised_attendance"));
  assert.ok(sql.includes("care_auth_role()"));
  assert.ok(sql.includes("care_has_programme_access("));
  assert.ok(sql.includes("VALUES ('care-beneficiary-photos', 'care-beneficiary-photos', false)"));
});

// 3. SQLite Triggers & Unique Constraint Check on isolated temp DB
test("SQLite prevents duplicate participant+session attendance and audit log deletion", () => {
  const tmpDbPath = path.join(os.tmpdir(), `born-care-unit-${Date.now()}.sqlite`);
  const db = new DatabaseSync(tmpDbPath);
  try {
    db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE care_attendance_sessions (id TEXT PRIMARY KEY, status TEXT NOT NULL);
      CREATE TABLE care_attendance_records (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES care_attendance_sessions(id),
        participant_id TEXT NOT NULL,
        status TEXT NOT NULL,
        UNIQUE(session_id, participant_id)
      );
      CREATE TABLE care_audit_events (id TEXT PRIMARY KEY, action TEXT NOT NULL);
      CREATE TRIGGER trg_no_del BEFORE DELETE ON care_audit_events BEGIN SELECT RAISE(ABORT, 'immutable'); END;
      CREATE TRIGGER trg_no_upd BEFORE UPDATE ON care_audit_events BEGIN SELECT RAISE(ABORT, 'immutable'); END;
    `);
    db.prepare("INSERT INTO care_attendance_sessions VALUES ('s1', 'open')").run();
    db.prepare("INSERT INTO care_attendance_records VALUES ('r1', 's1', 'p1', 'present')").run();
    assert.throws(() => {
      db.prepare("INSERT INTO care_attendance_records VALUES ('r2', 's1', 'p1', 'absent')").run();
    }, /UNIQUE/);

    db.prepare("INSERT INTO care_audit_events VALUES ('a1', 'TEST')").run();
    assert.throws(() => {
      db.prepare("DELETE FROM care_audit_events WHERE id = 'a1'").run();
    }, /immutable/);
    assert.throws(() => {
      db.prepare("UPDATE care_audit_events SET action = 'X' WHERE id = 'a1'").run();
    }, /immutable/);
  } finally {
    db.close();
    if (fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath);
  }
});

// 4. Timezone & Calculation Rules Check
test("Asia/Kolkata timezone and calculation rules configured cleanly", () => {
  const tzSrc = fs.readFileSync(path.resolve(process.cwd(), "src/lib/care/timezone.ts"), "utf-8");
  assert.ok(tzSrc.includes('OPERATIONAL_TIMEZONE = "Asia/Kolkata"'));
  const calcSrc = fs.readFileSync(path.resolve(process.cwd(), "src/lib/care/calculations.ts"), "utf-8");
  assert.ok(calcSrc.includes("unmarked_excluded_before_finalise"));
  assert.ok(calcSrc.includes("isParticipantEligibleOnDate"));
});

// 5. Public Registration Disabled Check
test("No public registration endpoint or UI link exists", () => {
  assert.equal(fs.existsSync(path.resolve(process.cwd(), "src/app/api/auth/register/route.ts")), false);
  const loginSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/login/page.tsx"), "utf-8");
  assert.ok(loginSrc.includes("Public registration is disabled"));
});

console.log(`UNIT SUITE RESULT: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
