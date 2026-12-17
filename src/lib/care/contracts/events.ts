// ============================================================
// BORN CARE — FUTURE EVENTS MODULE INTEGRATION CONTRACT
// Prepares attendance sessions to bind to future BORN CARE
// events without building the full event management module yet.
// ============================================================

import type { AttendanceStatsSummary, ParticipantType } from "../types";

export interface CareEventReference {
  eventId: string;
  title: string;
  eventDate: string;
  programmeId: string;
  expectedParticipantCount: number | null;
}

export interface EventAttendanceSummaryContract {
  eventReferenceId: string;
  eventTitle: string | null;
  sessionId: string;
  sessionCode: string;
  sessionDate: string;
  sessionStatus: string;
  expectedParticipants: number;
  actualAttendedParticipants: number;
  staffParticipants: number;
  volunteerParticipants: number;
  breakdownByCategory: Record<ParticipantType, number>;
  stats: AttendanceStatsSummary;
}
