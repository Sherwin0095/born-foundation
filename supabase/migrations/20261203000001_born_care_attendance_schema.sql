-- ============================================================
-- BORN CARE — ATTENDANCE MANAGEMENT SYSTEM POSTGRESQL SCHEMA
-- Target: Dedicated Supabase Project (isolated from public site)
-- Timezone standard: Asia/Kolkata
-- Safeguarding: Zero anonymous/public access on all tables.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE care_role_enum AS ENUM (
    'super_admin',
    'management',
    'programme_coordinator',
    'attendance_staff',
    'auditor'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE participant_type_enum AS ENUM (
    'beneficiary',
    'women_participant',
    'staff',
    'volunteer'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE enrolment_status_enum AS ENUM (
    'active',
    'inactive',
    'completed',
    'suspended',
    'archived'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE session_type_enum AS ENUM (
    'daily_attendance',
    'morning_session',
    'afternoon_session',
    'educational_programme',
    'workshop',
    'community_activity',
    'special_event',
    'other'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE session_status_enum AS ENUM (
    'draft',
    'open',
    'submitted',
    'reviewed',
    'finalised'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE attendance_status_enum AS ENUM (
    'unmarked',
    'present',
    'absent',
    'late',
    'authorised_leave',
    'excused',
    'not_applicable'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE recording_method_enum AS ENUM (
    'manual',
    'bulk',
    'qr_ready_interface',
    'rfid_ready_interface',
    'external_api'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 2. Staff Profiles (linked to Supabase Auth users; public registration disabled)
CREATE TABLE IF NOT EXISTS public.care_staff_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  role care_role_enum NOT NULL DEFAULT 'attendance_staff',
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Programmes & Groups
CREATE TABLE IF NOT EXISTS public.care_programmes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  participant_category participant_type_enum NOT NULL DEFAULT 'beneficiary',
  requires_check_in_out BOOLEAN NOT NULL DEFAULT false,
  default_start_time TEXT,
  default_end_time TEXT,
  grace_period_minutes INTEGER NOT NULL DEFAULT 15 CHECK (grace_period_minutes >= 0 AND grace_period_minutes <= 180),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.care_staff_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.care_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id UUID NOT NULL REFERENCES public.care_programmes(id) ON DELETE RESTRICT,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  schedule_note TEXT,
  coordinator_user_id UUID REFERENCES public.care_staff_users(id),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at TIMESTAMPTZ
);

-- 4. Staff Programme / Group Assignments (least privilege scoping)
CREATE TABLE IF NOT EXISTS public.care_staff_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.care_staff_users(id) ON DELETE CASCADE,
  programme_id UUID NOT NULL REFERENCES public.care_programmes(id) ON DELETE CASCADE,
  group_id UUID REFERENCES public.care_groups(id) ON DELETE CASCADE,
  assignment_role TEXT NOT NULL DEFAULT 'marker',
  is_active BOOLEAN NOT NULL DEFAULT true,
  assigned_by UUID REFERENCES public.care_staff_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, programme_id, group_id)
);

-- 5. Participants (Beneficiaries, Women Development, Staff, Volunteers)
CREATE TABLE IF NOT EXISTS public.care_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_code TEXT UNIQUE NOT NULL,
  participant_type participant_type_enum NOT NULL DEFAULT 'beneficiary',
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) >= 2),
  date_of_birth DATE,
  gender TEXT,
  joining_date DATE NOT NULL,
  enrolment_status enrolment_status_enum NOT NULL DEFAULT 'active',
  primary_programme_id UUID NOT NULL REFERENCES public.care_programmes(id) ON DELETE RESTRICT,
  primary_group_id UUID REFERENCES public.care_groups(id) ON DELETE SET NULL,
  photo_storage_key TEXT,
  restricted_notes TEXT,
  guardian_contact_ref TEXT,
  external_badge_token TEXT UNIQUE,
  is_synthetic BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.care_staff_users(id),
  archived_by UUID REFERENCES public.care_staff_users(id),
  archived_at TIMESTAMPTZ,
  archive_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_dob_not_future CHECK (date_of_birth IS NULL OR date_of_birth <= (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE)
);

CREATE TABLE IF NOT EXISTS public.care_enrolments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL REFERENCES public.care_participants(id) ON DELETE CASCADE,
  programme_id UUID NOT NULL REFERENCES public.care_programmes(id) ON DELETE RESTRICT,
  group_id UUID REFERENCES public.care_groups(id) ON DELETE SET NULL,
  enrolled_from DATE NOT NULL,
  enrolled_until DATE,
  status enrolment_status_enum NOT NULL DEFAULT 'active',
  created_by UUID REFERENCES public.care_staff_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_enrol_dates CHECK (enrolled_until IS NULL OR enrolled_until >= enrolled_from)
);

-- 6. Holidays & Operational Settings
CREATE TABLE IF NOT EXISTS public.care_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date DATE NOT NULL,
  title TEXT NOT NULL,
  holiday_type TEXT NOT NULL CHECK (holiday_type IN ('public_holiday', 'organisation_holiday', 'centre_closure', 'non_working_day')),
  programme_id UUID REFERENCES public.care_programmes(id) ON DELETE CASCADE,
  notes TEXT,
  created_by UUID REFERENCES public.care_staff_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.care_attendance_settings (
  id TEXT PRIMARY KEY DEFAULT 'primary',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  present_counts_as_attended BOOLEAN NOT NULL DEFAULT true,
  late_counts_as_attended BOOLEAN NOT NULL DEFAULT true,
  late_weight_percent INTEGER NOT NULL DEFAULT 100 CHECK (late_weight_percent BETWEEN 0 AND 100),
  authorised_leave_mode TEXT NOT NULL DEFAULT 'exclude_from_denominator'
    CHECK (authorised_leave_mode IN ('exclude_from_denominator', 'count_as_absent', 'count_as_neutral')),
  excused_mode TEXT NOT NULL DEFAULT 'exclude_from_denominator'
    CHECK (excused_mode IN ('exclude_from_denominator', 'count_as_neutral')),
  not_applicable_excluded BOOLEAN NOT NULL DEFAULT true,
  unmarked_excluded_before_finalise BOOLEAN NOT NULL DEFAULT true,
  default_late_threshold_minutes INTEGER NOT NULL DEFAULT 15 CHECK (default_late_threshold_minutes BETWEEN 0 AND 180),
  allow_real_beneficiary_entry BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES public.care_staff_users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Attendance Sessions & Records
CREATE TABLE IF NOT EXISTS public.care_attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  session_type session_type_enum NOT NULL DEFAULT 'daily_attendance',
  participant_category participant_type_enum NOT NULL DEFAULT 'beneficiary',
  programme_id UUID NOT NULL REFERENCES public.care_programmes(id) ON DELETE RESTRICT,
  group_id UUID REFERENCES public.care_groups(id) ON DELETE SET NULL,
  session_date DATE NOT NULL,
  scheduled_start_time TEXT,
  scheduled_end_time TEXT,
  requires_time_tracking BOOLEAN NOT NULL DEFAULT false,
  status session_status_enum NOT NULL DEFAULT 'open',
  event_reference_id TEXT,
  event_title TEXT,
  expected_count INTEGER,
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_by UUID REFERENCES public.care_staff_users(id),
  submitted_by UUID REFERENCES public.care_staff_users(id),
  submitted_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES public.care_staff_users(id),
  reviewed_at TIMESTAMPTZ,
  finalised_by UUID REFERENCES public.care_staff_users(id),
  finalised_at TIMESTAMPTZ,
  reopened_by UUID REFERENCES public.care_staff_users(id),
  reopened_at TIMESTAMPTZ,
  reopen_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.care_attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.care_attendance_sessions(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.care_participants(id) ON DELETE RESTRICT,
  status attendance_status_enum NOT NULL DEFAULT 'unmarked',
  check_in_time TEXT,
  check_out_time TEXT,
  is_late_arrival BOOLEAN NOT NULL DEFAULT false,
  is_early_departure BOOLEAN NOT NULL DEFAULT false,
  duration_minutes INTEGER CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  reason TEXT,
  recording_method recording_method_enum NOT NULL DEFAULT 'manual',
  recorded_by UUID REFERENCES public.care_staff_users(id),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES public.care_staff_users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_attendance_session_participant UNIQUE (session_id, participant_id)
);

CREATE TABLE IF NOT EXISTS public.care_attendance_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_record_id UUID NOT NULL REFERENCES public.care_attendance_records(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.care_attendance_sessions(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.care_participants(id) ON DELETE RESTRICT,
  previous_status attendance_status_enum NOT NULL,
  new_status attendance_status_enum NOT NULL,
  previous_check_in TEXT,
  new_check_in TEXT,
  previous_check_out TEXT,
  new_check_out TEXT,
  reason TEXT NOT NULL CHECK (length(trim(reason)) >= 5),
  correction_status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK (correction_status IN ('pending_review', 'approved', 'rejected', 'applied')),
  requested_by UUID REFERENCES public.care_staff_users(id),
  approved_by UUID REFERENCES public.care_staff_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

-- 8. Optional Future Device Tokens (QR / RFID Interface)
CREATE TABLE IF NOT EXISTS public.care_external_device_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_name TEXT NOT NULL,
  device_type TEXT NOT NULL CHECK (device_type IN ('qr_scanner', 'rfid_reader', 'other')),
  programme_id UUID NOT NULL REFERENCES public.care_programmes(id) ON DELETE CASCADE,
  token_prefix TEXT NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  last_used_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.care_staff_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Immutable Audit Events
CREATE TABLE IF NOT EXISTS public.care_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.care_staff_users(id),
  actor_email TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  previous_value JSONB,
  new_value JSONB,
  reason TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent modification or deletion of audit history even at SQL level
CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Audit events are immutable and cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_care_audit_immutable ON public.care_audit_events;
CREATE TRIGGER trg_care_audit_immutable
  BEFORE UPDATE OR DELETE ON public.care_audit_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

-- Prevent ordinary direct updates to attendance records when session is finalised
CREATE OR REPLACE FUNCTION public.guard_finalised_attendance_record()
RETURNS TRIGGER AS $$
DECLARE
  v_status session_status_enum;
BEGIN
  SELECT status INTO v_status FROM public.care_attendance_sessions WHERE id = NEW.session_id;
  IF v_status = 'finalised' AND current_setting('born_care.allow_controlled_correction', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Finalised attendance records cannot be edited directly. Use the controlled correction process.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_guard_finalised_attendance ON public.care_attendance_records;
CREATE TRIGGER trg_guard_finalised_attendance
  BEFORE INSERT OR UPDATE ON public.care_attendance_records
  FOR EACH ROW EXECUTE FUNCTION public.guard_finalised_attendance_record();

-- 10. Indexes
CREATE INDEX IF NOT EXISTS idx_care_participants_prog ON public.care_participants(primary_programme_id, enrolment_status);
CREATE INDEX IF NOT EXISTS idx_care_participants_type ON public.care_participants(participant_type, enrolment_status);
CREATE INDEX IF NOT EXISTS idx_care_sessions_date ON public.care_attendance_sessions(session_date DESC, programme_id);
CREATE INDEX IF NOT EXISTS idx_care_records_session ON public.care_attendance_records(session_id, status);
CREATE INDEX IF NOT EXISTS idx_care_records_participant ON public.care_attendance_records(participant_id);
CREATE INDEX IF NOT EXISTS idx_care_holidays_date ON public.care_holidays(holiday_date);
CREATE INDEX IF NOT EXISTS idx_care_audit_created ON public.care_audit_events(created_at DESC);

-- 11. Security Definer Helper Functions for RLS
CREATE OR REPLACE FUNCTION public.care_auth_role()
RETURNS care_role_enum AS $$
  SELECT role FROM public.care_staff_users WHERE id = auth.uid() AND is_active = true;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.care_has_programme_access(p_programme_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.care_staff_users u
    WHERE u.id = auth.uid() AND u.is_active = true
      AND (
        u.role IN ('super_admin', 'management', 'auditor')
        OR EXISTS (
          SELECT 1 FROM public.care_staff_assignments a
          WHERE a.user_id = u.id AND a.programme_id = p_programme_id AND a.is_active = true
        )
      )
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- 12. Enable Strict Row Level Security (Zero anonymous access)
ALTER TABLE public.care_staff_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_programmes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_staff_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_enrolments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_attendance_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_attendance_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_external_device_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_audit_events ENABLE ROW LEVEL SECURITY;

-- Policies (Authenticated active BORN CARE staff only)
CREATE POLICY care_staff_read_self_or_admin ON public.care_staff_users
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.care_auth_role() IN ('super_admin', 'management', 'auditor'));

CREATE POLICY care_staff_admin_write ON public.care_staff_users
  FOR ALL TO authenticated
  USING (public.care_auth_role() = 'super_admin')
  WITH CHECK (public.care_auth_role() = 'super_admin');

CREATE POLICY care_programmes_read ON public.care_programmes
  FOR SELECT TO authenticated
  USING (public.care_auth_role() IS NOT NULL);

CREATE POLICY care_programmes_admin_write ON public.care_programmes
  FOR ALL TO authenticated
  USING (public.care_auth_role() = 'super_admin')
  WITH CHECK (public.care_auth_role() = 'super_admin');

CREATE POLICY care_groups_read ON public.care_groups
  FOR SELECT TO authenticated
  USING (public.care_auth_role() IS NOT NULL);

CREATE POLICY care_groups_write ON public.care_groups
  FOR ALL TO authenticated
  USING (public.care_auth_role() IN ('super_admin', 'programme_coordinator'))
  WITH CHECK (public.care_auth_role() IN ('super_admin', 'programme_coordinator'));

CREATE POLICY care_participants_scoped_read ON public.care_participants
  FOR SELECT TO authenticated
  USING (public.care_has_programme_access(primary_programme_id));

CREATE POLICY care_participants_write ON public.care_participants
  FOR ALL TO authenticated
  USING (
    public.care_auth_role() = 'super_admin'
    OR (public.care_auth_role() = 'programme_coordinator' AND public.care_has_programme_access(primary_programme_id))
  )
  WITH CHECK (
    public.care_auth_role() = 'super_admin'
    OR (public.care_auth_role() = 'programme_coordinator' AND public.care_has_programme_access(primary_programme_id))
  );

CREATE POLICY care_sessions_scoped_read ON public.care_attendance_sessions
  FOR SELECT TO authenticated
  USING (public.care_has_programme_access(programme_id));

CREATE POLICY care_sessions_scoped_write ON public.care_attendance_sessions
  FOR ALL TO authenticated
  USING (
    public.care_auth_role() IN ('super_admin', 'programme_coordinator', 'attendance_staff')
    AND public.care_has_programme_access(programme_id)
  )
  WITH CHECK (
    public.care_auth_role() IN ('super_admin', 'programme_coordinator', 'attendance_staff')
    AND public.care_has_programme_access(programme_id)
  );

CREATE POLICY care_records_scoped_read ON public.care_attendance_records
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.care_attendance_sessions s
      WHERE s.id = session_id AND public.care_has_programme_access(s.programme_id)
    )
  );

CREATE POLICY care_records_scoped_write ON public.care_attendance_records
  FOR ALL TO authenticated
  USING (
    public.care_auth_role() IN ('super_admin', 'programme_coordinator', 'attendance_staff')
    AND EXISTS (
      SELECT 1 FROM public.care_attendance_sessions s
      WHERE s.id = session_id AND public.care_has_programme_access(s.programme_id)
    )
  )
  WITH CHECK (
    public.care_auth_role() IN ('super_admin', 'programme_coordinator', 'attendance_staff')
    AND EXISTS (
      SELECT 1 FROM public.care_attendance_sessions s
      WHERE s.id = session_id AND public.care_has_programme_access(s.programme_id)
    )
  );

CREATE POLICY care_corrections_read ON public.care_attendance_corrections
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.care_attendance_sessions s
      WHERE s.id = session_id AND public.care_has_programme_access(s.programme_id)
    )
  );

CREATE POLICY care_corrections_insert ON public.care_attendance_corrections
  FOR INSERT TO authenticated
  WITH CHECK (
    public.care_auth_role() IN ('super_admin', 'programme_coordinator', 'attendance_staff')
    AND EXISTS (
      SELECT 1 FROM public.care_attendance_sessions s
      WHERE s.id = session_id AND public.care_has_programme_access(s.programme_id)
    )
  );

CREATE POLICY care_holidays_read ON public.care_holidays
  FOR SELECT TO authenticated
  USING (public.care_auth_role() IS NOT NULL);

CREATE POLICY care_holidays_write ON public.care_holidays
  FOR ALL TO authenticated
  USING (public.care_auth_role() IN ('super_admin', 'programme_coordinator'))
  WITH CHECK (public.care_auth_role() IN ('super_admin', 'programme_coordinator'));

CREATE POLICY care_settings_read ON public.care_attendance_settings
  FOR SELECT TO authenticated
  USING (public.care_auth_role() IS NOT NULL);

CREATE POLICY care_settings_write ON public.care_attendance_settings
  FOR ALL TO authenticated
  USING (public.care_auth_role() = 'super_admin')
  WITH CHECK (public.care_auth_role() = 'super_admin');

CREATE POLICY care_audit_read ON public.care_audit_events
  FOR SELECT TO authenticated
  USING (public.care_auth_role() IN ('super_admin', 'management', 'auditor'));

CREATE POLICY care_audit_insert ON public.care_audit_events
  FOR INSERT TO authenticated
  WITH CHECK (public.care_auth_role() IS NOT NULL);

-- Private storage bucket for optional authorised beneficiary photographs
INSERT INTO storage.buckets (id, name, public)
VALUES ('care-beneficiary-photos', 'care-beneficiary-photos', false)
ON CONFLICT (id) DO NOTHING;

-- Default Settings Row
INSERT INTO public.care_attendance_settings (id, timezone, allow_real_beneficiary_entry)
VALUES ('primary', 'Asia/Kolkata', false)
ON CONFLICT (id) DO NOTHING;
