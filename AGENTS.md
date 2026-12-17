# BORN CARE Attendance Management System — Engineering & Safeguarding Rules

All engineering changes in this repository must follow these mandatory rules.

## 1. Repository & Workspace Isolation
- This repository (`born-care-attendance`) is an **independent private Git repository** for the BORN CARE operational attendance module.
- The **BORN FOUNDATION** public website and dynamic CMS live in a separate sibling repository (`born-foundation`).
- **Always verify the Git root (`git rev-parse --show-toplevel`) and remote (`git remote -v`) before committing or pushing.**
- Never commit or push public website code into `born-care-attendance`, and never commit or push attendance/beneficiary code or data into `born-foundation`.
- Never share Supabase projects, database credentials, service-role keys, or session secrets between the public website and BORN CARE.

## 2. Child Safeguarding & Privacy Non-Negotiables
- Treat children's attendance, beneficiary identities, and restricted notes as strictly confidential.
- **Keep `.env`, `.env.local`, `.private/`, local SQLite files, bootstrap credential files, and uploaded beneficiary photographs outside Git.**
- Keep `allow_real_beneficiary_entry` set to `false` (Synthetic Test Mode) until production security, privacy policies, and backup schedules are reviewed and signed off.
- Never place confidential attendance data or beneficiary records in `public/`, browser `localStorage`, error messages, or server logs.
- Use synthetic seed records only during development and testing.

## 3. Architecture & Technical Standards
- Maintain strict TypeScript (`npm run type-check`), ESLint (`npm run lint`), and Tailwind CSS v4 tokens matching BORN FOUNDATION (`#285746`, `#1F493B`, `#FAF8F2`, `#DCE8DD`, `#BD785B`, `#C6A565`).
- Enforce all role-based access control (`super_admin`, `management`, `programme_coordinator`, `attendance_staff`, `auditor`) and programme/group scoping on the server and database layers (Supabase RLS + API guards).
- Keep operational dates and times in `Asia/Kolkata`.
- Keep all routine administrative changes (programmes, groups, holidays, rules, staff permissions) database-driven without requiring source edits.
- Keep spreadsheet exports protected against formula injection (`sanitizeSpreadsheetCell` / `escapeCsvCell`).

## 4. No AI Slop — Content & Documentation Standard
- Apply `.agents/skills/no-ai-slop/SKILL.md` and verify against `eval.md` for all UI labels, error messages, notifications, reports, and documentation.
- Use natural British English suitable for an Indian NGO (`organisation`, `programme`, `finalised`, `authorised`, `centre`, `colour`).
- Never use banned buzzwords (`delve`, `foster`, `leverage`, `utilize`, `facilitate`, `empower`, `streamline`, `robust`, `cutting-edge`, `transformative`, `elevate`, `embark`, `harness`, etc.).

## 5. Verification Before Committing
Run:
- `npm run type-check`
- `npm run lint`
- `npm run test`
- `npm run build`
- `npm run test:e2e` (against a production build)
