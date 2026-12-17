# BORN CARE — Security, Safeguarding & Permission Matrix

## 1. Safeguarding Controls
- Children's attendance and beneficiary details are confidential and never exposed on the public website or public storage buckets.
- `allow_real_beneficiary_entry` defaults to `false` in `care_attendance_settings`. While `false`, creating or importing non-synthetic records is rejected with HTTP `403`.
- Optional participant photographs are stored in `.private/care-photos/` (local mode) or private Supabase bucket `care-beneficiary-photos` (`public = false`) and streamed only after server session and programme-scope verification.
- Public registration is disabled. Only a Super Administrator can create or update staff accounts.
- `X-Robots-Tag: noindex, nofollow, noarchive` and `Cache-Control: no-store` prevent search indexing and proxy caching.
- Excel and CSV exports pass every cell through `sanitizeSpreadsheetCell()` / `escapeCsvCell()`, prefixing leading `=`, `+`, `-`, `@`, tab, or carriage return characters with `'` to block formula injection.

## 2. Role Permission Matrix

| Capability | Super Admin | Management | Programme Coordinator | Attendance Staff | Auditor |
|---|---|---|---|---|---|
| Dashboard & aggregate metrics | Yes | Yes | Assigned scope | Assigned scope | Yes |
| Register / edit / archive beneficiaries | Yes | Read-only | Assigned scope | Read-only | No |
| View restricted beneficiary notes | Yes | No | Assigned scope | No | No |
| Bulk Excel import & template | Yes | No | Assigned scope | No | No |
| Create & mark attendance sessions | Yes | No | Assigned scope | Assigned scope | No |
| Submit attendance | Yes | No | Assigned scope | Assigned scope | No |
| Review & finalise sessions | Yes | No | Assigned scope | No | No |
| Reopen finalised session (with reason) | Yes | No | No | No | No |
| Request / approve corrections | Both | No | Both | Request only | No |
| View & export reports (PDF/XLSX/CSV) | Yes | Yes | Assigned scope | No | Yes |
| Manage programmes, rules, users | Yes | No | Groups & holidays | No | No |
| View immutable audit history | Yes | Yes | No | No | Yes |

## 3. Attendance Calculation Rules
- Operational timezone: `Asia/Kolkata`.
- `Unmarked` records stay distinct from `Absent` and are excluded from the attendance percentage denominator until a session is `finalised` (configurable via `unmarked_excluded_before_finalise`).
- `Present` counts 100% toward attended count.
- `Late` counts toward attended count using `late_weight_percent` (default 100%) when `late_counts_as_attended` is enabled.
- `Authorised Leave` and `Excused` default to `exclude_from_denominator`.
- `Not Applicable` records are excluded from the denominator.
- Historical calculations ignore dates before a participant's `joining_date`, dates after `archived_at`, and configured holidays.
