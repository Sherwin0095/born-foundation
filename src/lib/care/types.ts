// ============================================================
// BORN CARE — ATTENDANCE MANAGEMENT SYSTEM DOMAIN TYPES
// ============================================================

export type CareRole =
  | "super_admin"
  | "management"
  | "programme_coordinator"
  | "attendance_staff"
  | "auditor";

export type ParticipantType =
  | "beneficiary"
  | "women_participant"
  | "staff"
  | "volunteer";

export type EnrolmentStatus =
  | "active"
  | "inactive"
  | "completed"
  | "suspended"
  | "archived";

export type SessionType =
  | "daily_attendance"
  | "morning_session"
  | "afternoon_session"
  | "educational_programme"
  | "workshop"
  | "community_activity"
  | "special_event"
  | "other";

export type SessionStatus =
  | "draft"
  | "open"
  | "submitted"
  | "reviewed"
  | "finalised";

export type AttendanceStatus =
  | "unmarked"
  | "present"
  | "absent"
  | "late"
  | "authorised_leave"
  | "excused"
  | "not_applicable";

export type RecordingMethod =
  | "manual"
  | "bulk"
  | "qr_ready_interface"
  | "rfid_ready_interface"
  | "external_api";

export type HolidayType =
  | "public_holiday"
  | "organisation_holiday"
  | "centre_closure"
  | "non_working_day";

export type AuthorisedLeaveRule =
  | "exclude_from_denominator"
  | "count_as_absent"
  | "count_as_neutral";

export type ExcusedRule =
  | "exclude_from_denominator"
  | "count_as_neutral";

export type CorrectionStatus =
  | "pending_review"
  | "approved"
  | "rejected"
  | "applied";

export interface CareStaffUser {
  id: string;
  email: string;
  full_name: string;
  role: CareRole;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StaffAssignment {
  id: string;
  user_id: string;
  programme_id: string;
  group_id: string | null;
  assignment_role: string;
  is_active: boolean;
  assigned_by: string | null;
  created_at: string;
}

export interface CareProgramme {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string | null;
  participant_category: ParticipantType;
  requires_check_in_out: boolean;
  default_start_time: string | null;
  default_end_time: string | null;
  grace_period_minutes: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface CareGroup {
  id: string;
  programme_id: string;
  code: string;
  name: string;
  schedule_note: string | null;
  coordinator_user_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface CareParticipant {
  id: string;
  participant_code: string;
  participant_type: ParticipantType;
  full_name: string;
  date_of_birth: string | null;
  age_years?: number | null;
  gender: string | null;
  joining_date: string;
  enrolment_status: EnrolmentStatus;
  primary_programme_id: string;
  primary_group_id: string | null;
  photo_storage_key: string | null;
  restricted_notes: string | null;
  guardian_contact_ref: string | null;
  external_badge_token: string | null;
  is_synthetic: boolean;
  created_by: string | null;
  archived_by: string | null;
  archived_at: string | null;
  archive_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface CareHoliday {
  id: string;
  holiday_date: string;
  title: string;
  holiday_type: HolidayType;
  programme_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttendanceSettings {
  id: string;
  timezone: string;
  present_counts_as_attended: boolean;
  late_counts_as_attended: boolean;
  late_weight_percent: number;
  authorised_leave_mode: AuthorisedLeaveRule;
  excused_mode: ExcusedRule;
  not_applicable_excluded: boolean;
  unmarked_excluded_before_finalise: boolean;
  default_late_threshold_minutes: number;
  allow_real_beneficiary_entry: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface AttendanceSession {
  id: string;
  session_code: string;
  title: string;
  session_type: SessionType;
  participant_category: ParticipantType;
  programme_id: string;
  group_id: string | null;
  session_date: string;
  scheduled_start_time: string | null;
  scheduled_end_time: string | null;
  requires_time_tracking: boolean;
  status: SessionStatus;
  event_reference_id: string | null;
  event_title: string | null;
  expected_count: number | null;
  notes: string | null;
  version: number;
  created_by: string | null;
  submitted_by: string | null;
  submitted_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  finalised_by: string | null;
  finalised_at: string | null;
  reopened_by: string | null;
  reopened_at: string | null;
  reopen_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttendanceRecord {
  id: string;
  session_id: string;
  participant_id: string;
  status: AttendanceStatus;
  check_in_time: string | null;
  check_out_time: string | null;
  is_late_arrival: boolean;
  is_early_departure: boolean;
  duration_minutes: number | null;
  reason: string | null;
  recording_method: RecordingMethod;
  recorded_by: string | null;
  recorded_at: string;
  updated_by: string | null;
  updated_at: string;
  version: number;
}

export interface AttendanceCorrection {
  id: string;
  attendance_record_id: string;
  session_id: string;
  participant_id: string;
  previous_status: AttendanceStatus;
  new_status: AttendanceStatus;
  previous_check_in: string | null;
  new_check_in: string | null;
  previous_check_out: string | null;
  new_check_out: string | null;
  reason: string;
  correction_status: CorrectionStatus;
  requested_by: string | null;
  approved_by: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface AuditEvent {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  previous_value: string | null;
  new_value: string | null;
  reason: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface ExternalDeviceToken {
  id: string;
  device_name: string;
  device_type: "qr_scanner" | "rfid_reader" | "other";
  programme_id: string;
  token_prefix: string;
  is_active: boolean;
  last_used_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface AttendanceStatsSummary {
  totalRecords: number;
  expectedCount: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  authorisedLeaveCount: number;
  excusedCount: number;
  notApplicableCount: number;
  unmarkedCount: number;
  attendancePercentage: number | null;
  calculationRuleSummary: string;
}
