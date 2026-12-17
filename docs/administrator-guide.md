# BORN CARE — Administrator & Staff User Guide

## 1. Signing In
Open `/login` and sign in with your staff email and password. If you are a Super Administrator on a fresh local setup, check `.private/care-local-credentials.json` for generated local passwords.

## 2. Managing Programmes, Groups & Holidays
1. Open **Settings** from the sidebar.
2. Add programmes (for children, women development, staff, or volunteers) and enable **Require check-in / check-out times** only for programmes that need time tracking.
3. Add batches/groups under each programme.
4. Record public holidays and centre closures so expected attendance drops to zero on closed dates.
5. Assign Attendance Staff and Programme Coordinators to their authorised programmes or groups.

## 3. Registering & Importing Beneficiaries
1. Open **Beneficiaries**.
2. Click **Add Beneficiary** to register a single record. Age is calculated automatically from Date of Birth, and potential duplicates are flagged before saving.
3. For bulk registration, click **Import Template (.xlsx)**, fill in the `Participants_Import` sheet using codes from `Reference_Codes`, and upload via **Bulk Excel Import**.
4. Use **Archive** when a participant leaves; historical attendance before the archive date remains intact.

## 4. Marking & Finalising Daily Attendance
1. Open **Daily Attendance** (or **Staff & Volunteers** for staff/volunteer registers).
2. Click **New Session** or choose an existing session.
3. Mark statuses individually, select multiple checkboxes for **Mark Selected**, or use **Mark All Present** (with confirmation).
4. Click **Save Attendance** to store progress without turning `Unmarked` rows into `Absent`.
5. Click **Submit Session** when finished. Coordinators review and click **Finalise Register** to lock records.
6. To change a submitted or finalised record, click **Correct** next to the participant and enter a reason. Every correction is logged in **Audit History**.

## 5. Reports & Exports
Open **Reports & Exports**, choose any of the 10 report types and date range, click **Generate Report**, and export to PDF, Excel (`.xlsx`), CSV, or print layout.
