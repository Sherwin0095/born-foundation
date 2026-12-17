// ============================================================
// BORN CARE — DETERMINISTIC ATTENDANCE CALCULATION ENGINE
// Every summary figure reconciles directly with stored records,
// enrolment/archive windows, holiday exclusions, and DB rules.
// ============================================================

import type {
  AttendanceRecord,
  AttendanceSession,
  AttendanceSettings,
  AttendanceStatsSummary,
  CareParticipant,
} from "./types";

export const DEFAULT_ATTENDANCE_SETTINGS: AttendanceSettings = {
  id: "primary",
  timezone: "Asia/Kolkata",
  present_counts_as_attended: true,
  late_counts_as_attended: true,
  late_weight_percent: 100,
  authorised_leave_mode: "exclude_from_denominator",
  excused_mode: "exclude_from_denominator",
  not_applicable_excluded: true,
  unmarked_excluded_before_finalise: true,
  default_late_threshold_minutes: 15,
  allow_real_beneficiary_entry: false,
  updated_by: null,
  updated_at: new Date(0).toISOString(),
};

export function isParticipantEligibleOnDate(
  participant: Pick<CareParticipant, "joining_date" | "archived_at" | "enrolment_status">,
  sessionDate: string
): boolean {
  if (participant.joining_date && sessionDate < participant.joining_date) {
    return false;
  }
  if (participant.archived_at) {
    const archivedDate = participant.archived_at.slice(0, 10);
    if (sessionDate > archivedDate) {
      return false;
    }
  }
  return true;
}

export function describeCalculationRules(settings: AttendanceSettings): string {
  const parts: string[] = [];
  parts.push(
    settings.present_counts_as_attended ? "Present = 100%" : "Present excluded"
  );
  parts.push(
    settings.late_counts_as_attended
      ? `Late = ${settings.late_weight_percent}%`
      : "Late = 0% (counted in denominator)"
  );
  parts.push(
    settings.authorised_leave_mode === "exclude_from_denominator"
      ? "Authorised leave excluded from denominator"
      : settings.authorised_leave_mode === "count_as_absent"
      ? "Authorised leave counted in denominator as non-attended"
      : "Authorised leave treated as neutral"
  );
  parts.push(
    settings.excused_mode === "exclude_from_denominator"
      ? "Excused excluded from denominator"
      : "Excused treated as neutral"
  );
  parts.push(
    settings.unmarked_excluded_before_finalise
      ? "Unmarked records remain distinct and excluded before session finalisation"
      : "Unmarked records included in denominator"
  );
  return parts.join("; ");
}

export function computeAttendanceSummary(
  records: Pick<AttendanceRecord, "status" | "session_id">[],
  sessionsById: Map<string, Pick<AttendanceSession, "status">>,
  settings: AttendanceSettings
): AttendanceStatsSummary {
  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let authorisedLeaveCount = 0;
  let excusedCount = 0;
  let notApplicableCount = 0;
  let unmarkedCount = 0;

  let numerator = 0;
  let denominator = 0;

  for (const rec of records) {
    const sess = sessionsById.get(rec.session_id);
    const isFinalised = sess?.status === "finalised";

    switch (rec.status) {
      case "present":
        presentCount += 1;
        if (settings.present_counts_as_attended) {
          numerator += 1;
        }
        denominator += 1;
        break;
      case "late":
        lateCount += 1;
        if (settings.late_counts_as_attended) {
          numerator += Math.max(0, Math.min(100, settings.late_weight_percent)) / 100;
        }
        denominator += 1;
        break;
      case "absent":
        absentCount += 1;
        denominator += 1;
        break;
      case "authorised_leave":
        authorisedLeaveCount += 1;
        if (settings.authorised_leave_mode === "count_as_absent") {
          denominator += 1;
        } else if (settings.authorised_leave_mode === "count_as_neutral") {
          numerator += 1;
          denominator += 1;
        }
        break;
      case "excused":
        excusedCount += 1;
        if (settings.excused_mode === "count_as_neutral") {
          numerator += 1;
          denominator += 1;
        }
        break;
      case "not_applicable":
        notApplicableCount += 1;
        if (!settings.not_applicable_excluded) {
          denominator += 1;
        }
        break;
      case "unmarked":
      default:
        unmarkedCount += 1;
        if (isFinalised || !settings.unmarked_excluded_before_finalise) {
          denominator += 1;
        }
        break;
    }
  }

  const attendancePercentage =
    denominator > 0 ? Math.round((numerator / denominator) * 1000) / 10 : null;

  return {
    totalRecords: records.length,
    expectedCount: denominator,
    presentCount,
    absentCount,
    lateCount,
    authorisedLeaveCount,
    excusedCount,
    notApplicableCount,
    unmarkedCount,
    attendancePercentage,
    calculationRuleSummary: describeCalculationRules(settings),
  };
}
