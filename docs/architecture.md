# BORN CARE — System Architecture & Database Schema

## 1. Module Isolation
**BORN CARE** (`born-care-attendance`) is the first operational module of the BORN FOUNDATION internal platform. It runs as an independent Next.js 16 (App Router) + TypeScript strict + Tailwind CSS v4 application with its own Git repository, Vercel project, authentication cookies, environment variables, and Supabase PostgreSQL project. It has zero runtime or file dependencies on the public website repository (`born-foundation`).

## 2. Database Drivers
- **Cloud Production (`supabase`):** Uses `@supabase/ssr` and `@supabase/supabase-js` against a dedicated BORN CARE Supabase PostgreSQL database (`supabase/migrations/20261203000001_born_care_attendance_schema.sql`).
- **Local Persistent Mode (`local_sqlite`):** Uses Node.js built-in `node:sqlite` stored in `.private/born-care.sqlite` (outside `public/` and excluded from Git) when `NEXT_PUBLIC_CARE_OFFLINE_MODE=true` or `ALLOW_LOCAL_CARE_DB=true`.

## 3. Core Tables
- `care_staff_users`: Staff accounts and roles (`super_admin`, `management`, `programme_coordinator`, `attendance_staff`, `auditor`).
- `care_programmes` & `care_groups`: Programmes, check-in/out configuration, grace period, and batches.
- `care_staff_assignments`: Maps coordinators and attendance staff to assigned programmes or groups.
- `care_participants` & `care_enrolments`: Separate `participant_type` values (`beneficiary`, `women_participant`, `staff`, `volunteer`), auto-generated IDs, joining dates, archive metadata, optional private photo keys, and opaque `external_badge_token` values.
- `care_holidays`: Organisation-wide and programme-specific non-working days.
- `care_attendance_settings`: Database-persisted calculation rules, `Asia/Kolkata` timezone setting, and `allow_real_beneficiary_entry` safeguarding gate.
- `care_attendance_sessions`: Session lifecycle (`draft` → `open` → `submitted` → `reviewed` → `finalised`), optimistic `version` counter, and optional `event_reference_id` integration fields.
- `care_attendance_records`: Enforces `UNIQUE (session_id, participant_id)` to prevent duplicates; tracks status, check-in/out times, late/early flags, duration, and recording method.
- `care_attendance_corrections`: Controlled post-submission/post-finalisation edits with previous/new state and mandatory reason.
- `care_external_device_tokens`: Disabled-by-default interface table for optional future QR/RFID scanners.
- `care_audit_events`: Immutable append-only audit trail protected by database triggers against `UPDATE` and `DELETE`.

## 4. Route & API Inventory
- **Pages:** `/login`, `/care` (Dashboard), `/care/attendance` (Daily Attendance & Corrections), `/care/beneficiaries` (Registry & Bulk Import), `/care/calendar` (Monthly Grid & Individual History), `/care/staff-attendance` (Staff & Volunteers), `/care/reports` (10 Reports & Exports), `/care/settings` (Dynamic Rules, Programmes, Groups, Holidays, Staff), `/care/audit` (Audit History).
- **APIs:** `/api/auth/*` (`login`, `logout`, `session`, `reauthenticate`), `/api/care/overview`, `/api/care/programmes`, `/api/care/participants`, `/api/care/participants/[id]`, `/api/care/participants/[id]/photo`, `/api/care/participants/import`, `/api/care/sessions`, `/api/care/sessions/[id]`, `/api/care/corrections`, `/api/care/corrections/[id]`, `/api/care/calendar`, `/api/care/reports`, `/api/care/settings`, `/api/care/audit`, `/api/care/integrations/events`, `/api/care/integrations/device-checkin`.

## 5. Future BORN CARE Module Compatibility
Future modules (Beneficiary Services, Finance, Receipts, Donations, Education, Healthcare, Events, Inventory, Staff Management, Communications) can attach to `care_programmes`, `care_participants.id`, and `care_attendance_sessions.event_reference_id` without altering existing tables or breaking attendance audit history.
