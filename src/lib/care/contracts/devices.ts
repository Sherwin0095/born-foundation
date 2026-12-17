// ============================================================
// BORN CARE — OPTIONAL FUTURE QR / RFID DEVICE CONTRACT
// Manual attendance remains the primary working method.
// External devices require explicit token activation, zero-PII
// opaque badge tokens, duplicate protection, and server RBAC.
// ============================================================

import type { AttendanceStatus, RecordingMethod } from "../types";

export interface ExternalDeviceCheckInPayload {
  sessionId: string;
  /** Opaque non-PII random badge token assigned to participant; never contains name or DOB. */
  badgeToken: string;
  action: "check_in" | "check_out";
  eventTimestampIso?: string;
  deviceMethod: Extract<RecordingMethod, "qr_ready_interface" | "rfid_ready_interface" | "external_api">;
}

export interface ExternalDeviceCheckInResponse {
  accepted: boolean;
  duplicateIgnored: boolean;
  sessionId: string;
  participantCode: string;
  recordedStatus: AttendanceStatus;
  checkInTime: string | null;
  checkOutTime: string | null;
  recordedAt: string;
}
