# BORN CARE — Deployment, Migration & Backup Procedures

## 1. Independent Supabase Setup
1. Create a **separate Supabase project** dedicated exclusively to BORN CARE (do not reuse the public website Supabase project).
2. In the Supabase SQL Editor, execute `supabase/migrations/20261203000001_born_care_attendance_schema.sql`.
3. Confirm Row Level Security is enabled on all `care_*` tables and that the `care-beneficiary-photos` storage bucket is private (`public = false`).
4. Create the initial Super Administrator account in Supabase Authentication (Email/Password), then insert the matching UUID row into `public.care_staff_users` with `role = 'super_admin'`.

## 2. Independent Vercel Deployment
1. Connect the private `born-care-attendance` GitHub repository to a **new Vercel project** (separate from the public website Vercel project).
2. Configure environment variables in Vercel (Production & Preview):
   - `NEXT_PUBLIC_CARE_OFFLINE_MODE=false`
   - `NEXT_PUBLIC_CARE_SUPABASE_URL`
   - `NEXT_PUBLIC_CARE_SUPABASE_ANON_KEY`
   - `CARE_SUPABASE_SERVICE_ROLE_KEY` (server-only, never `NEXT_PUBLIC_`)
   - `CARE_SESSION_SECRET` (random 32+ character string)
   - `NEXT_PUBLIC_CARE_SITE_URL` (private BORN CARE URL)
   - `CARE_TIMEZONE=Asia/Kolkata`
3. Deploy using `npm run build` (`next build --webpack`).

## 3. Backup & Recovery
- Enable Supabase automated daily backups and Point-in-Time Recovery (PITR) before disabling Synthetic Test Mode (`allow_real_beneficiary_entry = true`).
- Export monthly attendance registers (`.xlsx` and `.pdf`) into restricted organisational storage as secondary archival copies.
- Recovery: restore the Supabase database to the target timestamp via PITR, re-verify `care_attendance_settings` and latest `care_audit_events`, and confirm environment secrets in Vercel before restoring staff access.
