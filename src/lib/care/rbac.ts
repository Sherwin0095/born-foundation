// ============================================================
// BORN CARE — ROLE-BASED ACCESS CONTROL (RBAC) MATRIX
// Enforced on server API routes, repository guards, and UI.
// ============================================================

import type { CareRole, SessionStatus } from "./types";

export const CARE_ROLES: { value: CareRole; label: string; summary: string }[] = [
  {
    value: "super_admin",
    label: "Super Administrator",
    summary: "Full configuration, staff user management, programme/group setup, reopening finalised sessions, and all reports.",
  },
  {
    value: "management",
    label: "Management",
    summary: "Aggregate attendance dashboards, programme/staff/volunteer reports, and authorised exports.",
  },
  {
    value: "programme_coordinator",
    label: "Programme Coordinator",
    summary: "Manages assigned programmes/groups, reviews and finalises sessions, approves corrections, and manages assigned beneficiaries.",
  },
  {
    value: "attendance_staff",
    label: "Attendance Staff",
    summary: "Marks and submits attendance for assigned programmes/groups and requests corrections with a reason.",
  },
  {
    value: "auditor",
    label: "Auditor",
    summary: "Read-only access to authorised reports, attendance history, correction history, and immutable audit logs.",
  },
];

export const CARE_ROLE_PERMISSIONS: Record<CareRole, string[]> = {
  super_admin: [
    "view_dashboard",
    "manage_users",
    "manage_settings",
    "manage_programmes",
    "manage_groups",
    "manage_holidays",
    "manage_assignments",
    "view_beneficiaries",
    "manage_beneficiaries",
    "archive_beneficiaries",
    "import_beneficiaries",
    "view_restricted_notes",
    "view_sessions",
    "create_sessions",
    "mark_attendance",
    "submit_attendance",
    "review_attendance",
    "finalise_attendance",
    "reopen_attendance",
    "request_correction",
    "approve_correction",
    "view_staff_attendance",
    "mark_staff_attendance",
    "view_reports",
    "export_reports",
    "bulk_export_beneficiaries",
    "view_audit_logs",
    "manage_device_tokens",
  ],
  management: [
    "view_dashboard",
    "view_beneficiaries",
    "view_sessions",
    "view_staff_attendance",
    "view_reports",
    "export_reports",
    "view_audit_logs",
  ],
  programme_coordinator: [
    "view_dashboard",
    "manage_groups",
    "manage_holidays",
    "view_beneficiaries",
    "manage_beneficiaries",
    "archive_beneficiaries",
    "import_beneficiaries",
    "view_restricted_notes",
    "view_sessions",
    "create_sessions",
    "mark_attendance",
    "submit_attendance",
    "review_attendance",
    "finalise_attendance",
    "request_correction",
    "approve_correction",
    "view_staff_attendance",
    "mark_staff_attendance",
    "view_reports",
    "export_reports",
  ],
  attendance_staff: [
    "view_dashboard",
    "view_beneficiaries",
    "view_sessions",
    "create_sessions",
    "mark_attendance",
    "submit_attendance",
    "request_correction",
    "view_staff_attendance",
    "mark_staff_attendance",
  ],
  auditor: [
    "view_dashboard",
    "view_sessions",
    "view_staff_attendance",
    "view_reports",
    "export_reports",
    "view_audit_logs",
  ],
};

export function hasCarePermission(
  role: CareRole | null | undefined,
  permission: string
): boolean {
  if (!role) return false;
  return (CARE_ROLE_PERMISSIONS[role] || []).includes(permission);
}

export function canTransitionSessionStatus(
  role: CareRole,
  fromStatus: SessionStatus,
  toStatus: SessionStatus
): boolean {
  if (fromStatus === toStatus) return false;

  if (fromStatus === "draft" && toStatus === "open") {
    return hasCarePermission(role, "create_sessions") || hasCarePermission(role, "mark_attendance");
  }
  if ((fromStatus === "draft" || fromStatus === "open") && toStatus === "submitted") {
    return hasCarePermission(role, "submit_attendance");
  }
  if (fromStatus === "submitted" && toStatus === "reviewed") {
    return hasCarePermission(role, "review_attendance");
  }
  if ((fromStatus === "submitted" || fromStatus === "reviewed") && toStatus === "finalised") {
    return hasCarePermission(role, "finalise_attendance");
  }
  if (fromStatus === "finalised" && toStatus === "open") {
    return hasCarePermission(role, "reopen_attendance");
  }
  return false;
}

export function roleRequiresProgrammeAssignment(role: CareRole): boolean {
  return role === "attendance_staff" || role === "programme_coordinator";
}
