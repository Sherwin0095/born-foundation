# BORN CARE — Implementation Status & Verification Register

Status legend:
- **VERIFIED** — Implemented, built, and verified against live application / test run.
- **IMPLEMENTED** — Implemented in codebase/migration, awaiting external cloud credentials.
- **BLOCKED** — Requires external Supabase project keys, Vercel project setup, or organisational privacy sign-off.
- **NOT IMPLEMENTED** — Intentionally excluded from current scope.

| Area / Requirement | Classification | Evidence / Notes |
|---|---|---|
| Independent repository isolation (`born-care-attendance`) | **VERIFIED** | Separate folder, `package.json`, `tsconfig.json`, `.gitignore`, `.env.example`, `.git` history, and CI workflow. |
| Role-based access control (5 roles + programme/group scoping) | **VERIFIED** | Enforced server-side across APIs, SQLite repository, and tested via unit + E2E tests. |
| Beneficiary registration, duplicate check, archive/restore, Excel import | **VERIFIED** | Auto-IDs, calculated age, private photo storage, `.xlsx` template & import validation tested. |
| Dashboard, Daily Attendance, Sessions, Check-in/out, Corrections | **VERIFIED** | Live database metrics, `Draft -> Open -> Submitted -> Reviewed -> Finalised`, concurrency & duplicate locks tested. |
| Calendar, History, Staff & Volunteer separation, 10 Reports + PDF/XLSX/CSV | **VERIFIED** | Separate category totals, formula-injection sanitization, PDF/Excel exports tested. |
| Dynamic Settings & Immutable Audit History | **VERIFIED** | DB-backed rules, programmes, groups, holidays, users, assignments; audit `DELETE`/`UPDATE` blocked. |
| Event & QR/RFID integration contracts | **IMPLEMENTED** | Typed contracts and authenticated endpoints ready; hardware devices inactive by default. |
| Live BORN CARE Supabase project & RLS execution | **BLOCKED** | Migration `20261203000001_born_care_attendance_schema.sql` ready; awaiting separate Supabase project keys. |
| Independent Vercel deployment & real beneficiary sign-off | **BLOCKED** | `vercel.json` and docs ready; awaiting Vercel project binding and organisational privacy sign-off. |
| Live QR/RFID hardware scanner drivers & full Events module | **NOT IMPLEMENTED** | Out of scope for Phase 1; integration contracts preserved. |
