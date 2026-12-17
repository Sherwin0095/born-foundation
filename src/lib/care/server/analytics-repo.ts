// ============================================================
// BORN CARE — DASHBOARD ANALYTICS, CALENDAR & REPORT ENGINE
// Every metric is computed directly from stored database records.
// Separates beneficiaries, women development, staff & volunteers.
// ============================================================

import { computeAttendanceSummary, describeCalculationRules, isParticipantEligibleOnDate } from "../calculations";
import { addDaysIso, getMonthRange, getTodayKolkataDate } from "../timezone";
import { getAttendanceSettings, listGroups, listHolidays, listProgrammes } from "./admin-repo";
import { listCorrections, getRecordsForSessions, listSessions } from "./attendance-repo";
import { listParticipants } from "./participants-repo";
import type {
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatsSummary,
  CareGroup,
  CareHoliday,
  CareParticipant,
  CareProgramme,
  CareStaffUser,
  ParticipantType,
} from "../types";
import type { EventAttendanceSummaryContract } from "../contracts/events";

export interface DashboardPayload {
  selectedDate: string;
  selectedProgrammeId: string | null;
  participantCategory: ParticipantType;
  totalEnrolledBeneficiaries: number;
  expectedToday: number;
  presentToday: number;
  absentToday: number;
  authorisedLeaveToday: number;
  lateToday: number;
  unmarkedToday: number;
  attendancePercentage: number | null;
  calculationRuleSummary: string;
  isHolidayToday: CareHoliday | null;
  pendingCorrectionsCount: number;
  trends: {
    date: string;
    present: number;
    late: number;
    absent: number;
    unmarked: number;
    percentage: number | null;
  }[];
  programmeBreakdown: {
    programmeId: string;
    programmeName: string;
    participantCategory: ParticipantType;
    enrolledCount: number;
    sessionsCount: number;
    presentCount: number;
    absentCount: number;
    lateCount: number;
    unmarkedCount: number;
    percentage: number | null;
  }[];
  recentSessions: (AttendanceSession & { programmeName: string; groupName: string | null; summary: AttendanceStatsSummary })[];
  categoryTotals: Record<ParticipantType, { enrolled: number; presentToday: number; absentToday: number }>;
}

export async function getDashboardAnalytics(
  user: CareStaffUser,
  options?: { date?: string; programmeId?: string | null; category?: ParticipantType }
): Promise<DashboardPayload> {
  const selectedDate = options?.date || getTodayKolkataDate();
  const category: ParticipantType = options?.category || "beneficiary";
  const selectedProgrammeId = options?.programmeId || null;

  const [programmes, groups, allParticipants, settings, holidays, corrections] = await Promise.all([
    listProgrammes(false),
    listGroups(),
    listParticipants(user, { status: "all" }),
    getAttendanceSettings(),
    listHolidays({ from: addDaysIso(selectedDate, -14), to: selectedDate }),
    listCorrections(user, { status: "pending_review" }),
  ]);

  const progById = new Map(programmes.map((p) => [p.id, p]));
  const grpById = new Map(groups.map((g) => [g.id, g]));

  // Category separation so children/beneficiaries, women development, staff & volunteers never mix
  const categoryTotals: Record<ParticipantType, { enrolled: number; presentToday: number; absentToday: number }> = {
    beneficiary: { enrolled: 0, presentToday: 0, absentToday: 0 },
    women_participant: { enrolled: 0, presentToday: 0, absentToday: 0 },
    staff: { enrolled: 0, presentToday: 0, absentToday: 0 },
    volunteer: { enrolled: 0, presentToday: 0, absentToday: 0 },
  };

  for (const p of allParticipants) {
    if (p.enrolment_status === "active" && isParticipantEligibleOnDate(p, selectedDate)) {
      categoryTotals[p.participant_type].enrolled += 1;
    }
  }

  const filteredParticipants = allParticipants.filter(
    (p) =>
      p.participant_type === category &&
      p.enrolment_status === "active" &&
      isParticipantEligibleOnDate(p, selectedDate) &&
      (!selectedProgrammeId || p.primary_programme_id === selectedProgrammeId)
  );

  const trendFrom = addDaysIso(selectedDate, -13);
  const sessionsRange = await listSessions(user, {
    fromDate: trendFrom,
    toDate: selectedDate,
    programmeId: selectedProgrammeId || undefined,
  });

  const allTodaySessions = await listSessions(user, {
    date: selectedDate,
    programmeId: selectedProgrammeId || undefined,
  });

  const allSessionIds = Array.from(new Set([...sessionsRange, ...allTodaySessions].map((s) => s.id)));
  const allRecords = await getRecordsForSessions(allSessionIds);

  // Fill category today totals cleanly
  const todaySessMap = new Map(allTodaySessions.map((s) => [s.id, s]));
  for (const rec of allRecords) {
    const sess = todaySessMap.get(rec.session_id);
    if (!sess) continue;
    if (rec.status === "present" || rec.status === "late") {
      categoryTotals[sess.participant_category].presentToday += 1;
    } else if (rec.status === "absent") {
      categoryTotals[sess.participant_category].absentToday += 1;
    }
  }

  const categoryTodaySessions = allTodaySessions.filter((s) => s.participant_category === category);
  const categoryTodaySessMap = new Map(categoryTodaySessions.map((s) => [s.id, { status: s.status }]));
  const todayRecords = allRecords.filter((r) => categoryTodaySessMap.has(r.session_id));

  // Include unmarked rows for active sessions on selectedDate that haven't saved all records yet
  const recordedKeySet = new Set(todayRecords.map((r) => `${r.session_id}:${r.participant_id}`));
  const augmentedTodayRecords: Pick<AttendanceRecord, "status" | "session_id">[] = [...todayRecords];

  for (const sess of categoryTodaySessions) {
    const eligible = allParticipants.filter(
      (p) =>
        p.participant_type === sess.participant_category &&
        p.primary_programme_id === sess.programme_id &&
        (!sess.group_id || p.primary_group_id === sess.group_id) &&
        p.enrolment_status === "active" &&
        isParticipantEligibleOnDate(p, sess.session_date)
    );
    for (const p of eligible) {
      if (!recordedKeySet.has(`${sess.id}:${p.id}`)) {
        augmentedTodayRecords.push({ session_id: sess.id, status: "unmarked" });
      }
    }
  }

  const todaySummary = computeAttendanceSummary(augmentedTodayRecords, categoryTodaySessMap, settings);
  const isHolidayToday =
    holidays.find(
      (h) => h.holiday_date === selectedDate && (!h.programme_id || h.programme_id === selectedProgrammeId)
    ) || null;

  // 14-day trend for selected category
  const trends: DashboardPayload["trends"] = [];
  for (let offset = -13; offset <= 0; offset++) {
    const day = addDaysIso(selectedDate, offset);
    const daySessions = sessionsRange.filter((s) => s.session_date === day && s.participant_category === category);
    const dayMap = new Map(daySessions.map((s) => [s.id, { status: s.status }]));
    const dayRecords = allRecords.filter((r) => dayMap.has(r.session_id));
    const sum = computeAttendanceSummary(dayRecords, dayMap, settings);
    trends.push({
      date: day,
      present: sum.presentCount,
      late: sum.lateCount,
      absent: sum.absentCount,
      unmarked: sum.unmarkedCount,
      percentage: sum.attendancePercentage,
    });
  }

  // Programme-wise breakdown (today's records for selected category)
  const programmeBreakdown: DashboardPayload["programmeBreakdown"] = programmes
    .filter((p) => p.participant_category === category && (!selectedProgrammeId || p.id === selectedProgrammeId))
    .map((prog) => {
      const enrolledCount = allParticipants.filter(
        (pt) =>
          pt.primary_programme_id === prog.id &&
          pt.enrolment_status === "active" &&
          isParticipantEligibleOnDate(pt, selectedDate)
      ).length;
      const progTodaySessions = categoryTodaySessions.filter((s) => s.programme_id === prog.id);
      const progMap = new Map(progTodaySessions.map((s) => [s.id, { status: s.status }]));
      const progRecords = augmentedTodayRecords.filter((r) => progMap.has(r.session_id));
      const sum = computeAttendanceSummary(progRecords, progMap, settings);
      return {
        programmeId: prog.id,
        programmeName: prog.name,
        participantCategory: prog.participant_category,
        enrolledCount,
        sessionsCount: progTodaySessions.length,
        presentCount: sum.presentCount,
        absentCount: sum.absentCount,
        lateCount: sum.lateCount,
        unmarkedCount: sum.unmarkedCount,
        percentage: sum.attendancePercentage,
      };
    });

  // Recent sessions activity
  const recentSessions = sessionsRange.slice(0, 6).map((s) => {
    const recs = allRecords.filter((r) => r.session_id === s.id);
    const sum = computeAttendanceSummary(recs, new Map([[s.id, { status: s.status }]]), settings);
    return {
      ...s,
      programmeName: progById.get(s.programme_id)?.name || "Programme",
      groupName: s.group_id ? grpById.get(s.group_id)?.name || null : null,
      summary: sum,
    };
  });

  return {
    selectedDate,
    selectedProgrammeId,
    participantCategory: category,
    totalEnrolledBeneficiaries: filteredParticipants.length,
    expectedToday: isHolidayToday ? 0 : todaySummary.expectedCount,
    presentToday: todaySummary.presentCount,
    absentToday: todaySummary.absentCount,
    authorisedLeaveToday: todaySummary.authorisedLeaveCount,
    lateToday: todaySummary.lateCount,
    unmarkedToday: todaySummary.unmarkedCount,
    attendancePercentage: todaySummary.attendancePercentage,
    calculationRuleSummary: describeCalculationRules(settings),
    isHolidayToday,
    pendingCorrectionsCount: corrections.length,
    trends,
    programmeBreakdown,
    recentSessions,
    categoryTotals,
  };
}

export type ReportType =
  | "daily_register"
  | "weekly_summary"
  | "monthly_register"
  | "individual_history"
  | "programme_report"
  | "staff_report"
  | "volunteer_report"
  | "absence_report"
  | "late_arrival_report"
  | "correction_history";

export interface ReportResult {
  reportType: ReportType;
  title: string;
  generatedAt: string;
  periodLabel: string;
  calculationRules: string;
  columns: { key: string; label: string }[];
  rows: Record<string, string | number | null>[];
  summary: AttendanceStatsSummary | null;
}

export async function generateReport(
  user: CareStaffUser,
  params: {
    reportType: ReportType;
    fromDate: string;
    toDate: string;
    programmeId?: string;
    groupId?: string;
    participantId?: string;
    statusFilter?: string;
  }
): Promise<ReportResult> {
  const [programmes, groups, participants, settings] = await Promise.all([
    listProgrammes(true),
    listGroups(undefined, true),
    listParticipants(user, { status: "all" }),
    getAttendanceSettings(),
  ]);

  const progById = new Map<string, CareProgramme>(programmes.map((p) => [p.id, p]));
  const grpById = new Map<string, CareGroup>(groups.map((g) => [g.id, g]));
  const partById = new Map<string, CareParticipant>(participants.map((p) => [p.id, p]));

  const participantCategoryFilter: ParticipantType | undefined =
    params.reportType === "staff_report"
      ? "staff"
      : params.reportType === "volunteer_report"
      ? "volunteer"
      : undefined;

  const sessions = await listSessions(user, {
    fromDate: params.fromDate,
    toDate: params.toDate,
    programmeId: params.programmeId || undefined,
    groupId: params.groupId || undefined,
    participantCategory: participantCategoryFilter,
  });

  const sessById = new Map(sessions.map((s) => [s.id, s]));
  const records = await getRecordsForSessions(sessions.map((s) => s.id));
  const generatedAt = new Date().toISOString();
  const periodLabel = `${params.fromDate} to ${params.toDate} (Asia/Kolkata)`;
  const rulesText = describeCalculationRules(settings);

  if (params.reportType === "correction_history") {
    const corrections = await listCorrections(user);
    const filtered = corrections.filter((c) => {
      const s = sessById.get(c.session_id);
      if (params.programmeId && s && s.programme_id !== params.programmeId) return false;
      const d = c.created_at.slice(0, 10);
      return d >= params.fromDate && d <= params.toDate;
    });
    return {
      reportType: params.reportType,
      title: "Attendance Correction History",
      generatedAt,
      periodLabel,
      calculationRules: rulesText,
      columns: [
        { key: "date", label: "Correction Date" },
        { key: "session", label: "Session" },
        { key: "participantCode", label: "Participant ID" },
        { key: "participantName", label: "Name" },
        { key: "previousStatus", label: "Previous Status" },
        { key: "newStatus", label: "Corrected Status" },
        { key: "status", label: "Workflow State" },
        { key: "reason", label: "Reason" },
      ],
      rows: filtered.map((c) => {
        const s = sessById.get(c.session_id);
        const p = partById.get(c.participant_id);
        return {
          date: c.created_at.slice(0, 10),
          session: s ? `${s.session_date} — ${s.title}` : c.session_id,
          participantCode: p?.participant_code || c.participant_id,
          participantName: p?.full_name || "Unknown",
          previousStatus: c.previous_status,
          newStatus: c.new_status,
          status: c.correction_status,
          reason: c.reason,
        };
      }),
      summary: null,
    };
  }

  if (params.reportType === "programme_report" || params.reportType === "weekly_summary") {
    const rows = programmes
      .filter((p) => !params.programmeId || p.id === params.programmeId)
      .map((prog) => {
        const progSessions = sessions.filter((s) => s.programme_id === prog.id);
        const progMap = new Map(progSessions.map((s) => [s.id, { status: s.status }]));
        const progRecords = records.filter((r) => progMap.has(r.session_id));
        const sum = computeAttendanceSummary(progRecords, progMap, settings);
        return {
          programmeCode: prog.code,
          programmeName: prog.name,
          category: prog.participant_category,
          sessionsCount: progSessions.length,
          expected: sum.expectedCount,
          present: sum.presentCount,
          late: sum.lateCount,
          absent: sum.absentCount,
          authorisedLeave: sum.authorisedLeaveCount,
          unmarked: sum.unmarkedCount,
          attendancePercent: sum.attendancePercentage !== null ? `${sum.attendancePercentage}%` : "N/A",
        };
      });

    const overallSummary = computeAttendanceSummary(
      records,
      new Map(sessions.map((s) => [s.id, { status: s.status }])),
      settings
    );

    return {
      reportType: params.reportType,
      title: params.reportType === "weekly_summary" ? "Weekly Attendance Summary" : "Programme Attendance Report",
      generatedAt,
      periodLabel,
      calculationRules: rulesText,
      columns: [
        { key: "programmeCode", label: "Code" },
        { key: "programmeName", label: "Programme" },
        { key: "category", label: "Category" },
        { key: "sessionsCount", label: "Sessions" },
        { key: "expected", label: "Expected" },
        { key: "present", label: "Present" },
        { key: "late", label: "Late" },
        { key: "absent", label: "Absent" },
        { key: "authorisedLeave", label: "Auth Leave" },
        { key: "unmarked", label: "Unmarked" },
        { key: "attendancePercent", label: "Attendance %" },
      ],
      rows,
      summary: overallSummary,
    };
  }

  if (params.reportType === "monthly_register") {
    const scopedParticipants = participants.filter((p) => {
      if (params.programmeId && p.primary_programme_id !== params.programmeId) return false;
      if (params.groupId && p.primary_group_id !== params.groupId) return false;
      if (params.participantId && p.id !== params.participantId) return false;
      return true;
    });

    const rows = scopedParticipants.map((part) => {
      const partSessions = sessions.filter(
        (s) =>
          s.programme_id === part.primary_programme_id &&
          (!s.group_id || s.group_id === part.primary_group_id) &&
          isParticipantEligibleOnDate(part, s.session_date)
      );
      const partSessMap = new Map(partSessions.map((s) => [s.id, { status: s.status }]));
      const partRecs = records.filter((r) => r.participant_id === part.id && partSessMap.has(r.session_id));
      const sum = computeAttendanceSummary(partRecs, partSessMap, settings);
      return {
        participantCode: part.participant_code,
        fullName: part.full_name,
        category: part.participant_type,
        programme: progById.get(part.primary_programme_id)?.name || "",
        group: part.primary_group_id ? grpById.get(part.primary_group_id)?.name || "" : "",
        eligibleSessions: partSessions.length,
        present: sum.presentCount,
        late: sum.lateCount,
        absent: sum.absentCount,
        authorisedLeave: sum.authorisedLeaveCount,
        unmarked: sum.unmarkedCount,
        attendancePercent: sum.attendancePercentage !== null ? `${sum.attendancePercentage}%` : "N/A",
      };
    });

    const overallSummary = computeAttendanceSummary(
      records,
      new Map(sessions.map((s) => [s.id, { status: s.status }])),
      settings
    );

    return {
      reportType: params.reportType,
      title: "Monthly Attendance Register",
      generatedAt,
      periodLabel,
      calculationRules: rulesText,
      columns: [
        { key: "participantCode", label: "ID" },
        { key: "fullName", label: "Participant" },
        { key: "category", label: "Category" },
        { key: "programme", label: "Programme" },
        { key: "group", label: "Group" },
        { key: "eligibleSessions", label: "Eligible Sessions" },
        { key: "present", label: "Present" },
        { key: "late", label: "Late" },
        { key: "absent", label: "Absent" },
        { key: "authorisedLeave", label: "Auth Leave" },
        { key: "unmarked", label: "Unmarked" },
        { key: "attendancePercent", label: "Attendance %" },
      ],
      rows,
      summary: overallSummary,
    };
  }

  // Row-level session registers (daily_register, individual_history, staff_report, volunteer_report, absence_report, late_arrival_report)
  let filteredRecords = records.filter((r) => {
    if (params.participantId && r.participant_id !== params.participantId) return false;
    if (params.statusFilter && params.statusFilter !== "all" && r.status !== params.statusFilter) return false;
    if (params.reportType === "absence_report") return r.status === "absent";
    if (params.reportType === "late_arrival_report") return r.status === "late" || r.is_late_arrival;
    return true;
  });

  if (params.reportType === "individual_history" && params.participantId) {
    filteredRecords = filteredRecords.filter((r) => r.participant_id === params.participantId);
  }

  const titleMap: Record<ReportType, string> = {
    daily_register: "Daily Attendance Register",
    weekly_summary: "Weekly Attendance Summary",
    monthly_register: "Monthly Attendance Register",
    individual_history: "Individual Attendance History",
    programme_report: "Programme Attendance Report",
    staff_report: "Staff Attendance Report",
    volunteer_report: "Volunteer Participation Report",
    absence_report: "Absence Report",
    late_arrival_report: "Late Arrival Report",
    correction_history: "Attendance Correction History",
  };

  const rows = filteredRecords
    .map((r) => {
      const s = sessById.get(r.session_id);
      const p = partById.get(r.participant_id);
      if (!s || !p) return null;
      return {
        date: s.session_date,
        sessionCode: s.session_code,
        sessionTitle: s.title,
        programme: progById.get(s.programme_id)?.name || "",
        group: s.group_id ? grpById.get(s.group_id)?.name || "" : "",
        participantCode: p.participant_code,
        participantName: p.full_name,
        status: r.status,
        checkIn: r.check_in_time || "—",
        checkOut: r.check_out_time || "—",
        durationMinutes: r.duration_minutes ?? "—",
        reason: r.reason || "",
        sessionState: s.status,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const summary = computeAttendanceSummary(
    filteredRecords,
    new Map(sessions.map((s) => [s.id, { status: s.status }])),
    settings
  );

  return {
    reportType: params.reportType,
    title: titleMap[params.reportType],
    generatedAt,
    periodLabel,
    calculationRules: rulesText,
    columns: [
      { key: "date", label: "Date" },
      { key: "sessionTitle", label: "Session" },
      { key: "programme", label: "Programme" },
      { key: "participantCode", label: "ID" },
      { key: "participantName", label: "Name" },
      { key: "status", label: "Status" },
      { key: "checkIn", label: "Check In" },
      { key: "checkOut", label: "Check Out" },
      { key: "durationMinutes", label: "Duration (min)" },
      { key: "reason", label: "Notes / Reason" },
      { key: "sessionState", label: "Session State" },
    ],
    rows,
    summary,
  };
}

export async function getCalendarMonthData(
  user: CareStaffUser,
  params: {
    month: string; // YYYY-MM
    programmeId?: string;
    groupId?: string;
    participantId?: string;
    status?: string;
    sessionType?: string;
  }
) {
  const { start, end, daysInMonth } = getMonthRange(params.month);
  const [sessions, holidays, settings, participants] = await Promise.all([
    listSessions(user, {
      fromDate: start,
      toDate: end,
      programmeId: params.programmeId || undefined,
      groupId: params.groupId || undefined,
    }),
    listHolidays({ from: start, to: end, programmeId: params.programmeId || undefined }),
    getAttendanceSettings(),
    listParticipants(user, { status: "all" }),
  ]);

  const filteredSessions = params.sessionType
    ? sessions.filter((s) => s.session_type === params.sessionType)
    : sessions;
  const records = await getRecordsForSessions(filteredSessions.map((s) => s.id));

  const sessById = new Map(filteredSessions.map((s) => [s.id, s]));
  const partById = new Map(participants.map((p) => [p.id, p]));
  const holidayByDate = new Map(holidays.map((h) => [h.holiday_date, h]));

  const days: {
    date: string;
    holiday: CareHoliday | null;
    sessionsCount: number;
    present: number;
    late: number;
    absent: number;
    authorisedLeave: number;
    unmarked: number;
    percentage: number | null;
  }[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${start.slice(0, 7)}-${String(d).padStart(2, "0")}`;
    const daySessions = filteredSessions.filter((s) => s.session_date === iso);
    const daySessMap = new Map(daySessions.map((s) => [s.id, { status: s.status }]));
    const dayRecs = records.filter((r) => {
      if (!daySessMap.has(r.session_id)) return false;
      if (params.participantId && r.participant_id !== params.participantId) return false;
      if (params.status && params.status !== "all" && r.status !== params.status) return false;
      return true;
    });
    const sum = computeAttendanceSummary(dayRecs, daySessMap, settings);
    days.push({
      date: iso,
      holiday: holidayByDate.get(iso) || null,
      sessionsCount: daySessions.length,
      present: sum.presentCount,
      late: sum.lateCount,
      absent: sum.absentCount,
      authorisedLeave: sum.authorisedLeaveCount,
      unmarked: sum.unmarkedCount,
      percentage: sum.attendancePercentage,
    });
  }

  // Absence pattern detection (participants with >= 2 absences in selected period)
  const absenceCountByParticipant = new Map<string, number>();
  for (const r of records) {
    if (r.status === "absent") {
      absenceCountByParticipant.set(r.participant_id, (absenceCountByParticipant.get(r.participant_id) || 0) + 1);
    }
  }
  const absencePatterns = Array.from(absenceCountByParticipant.entries())
    .filter(([, count]) => count >= 2)
    .map(([participantId, absences]) => ({
      participantId,
      participantCode: partById.get(participantId)?.participant_code || participantId,
      fullName: partById.get(participantId)?.full_name || "Unknown",
      absences,
    }))
    .sort((a, b) => b.absences - a.absences);

  const participantHistoryRows = params.participantId
    ? records
        .filter((r) => r.participant_id === params.participantId)
        .map((r) => {
          const s = sessById.get(r.session_id);
          return {
            date: s?.session_date || "",
            sessionTitle: s?.title || "",
            sessionType: s?.session_type || "",
            sessionStatus: s?.status || "open",
            status: r.status,
            checkInTime: r.check_in_time,
            checkOutTime: r.check_out_time,
            reason: r.reason,
          };
        })
        .sort((a, b) => b.date.localeCompare(a.date))
    : [];

  return {
    month: start.slice(0, 7),
    days,
    absencePatterns,
    participantHistoryRows,
    sessions: filteredSessions,
    holidays,
  };
}

export async function getEventAttendanceSummary(
  user: CareStaffUser,
  eventReferenceId: string
): Promise<EventAttendanceSummaryContract[]> {
  const sessions = await listSessions(user);
  const matched = sessions.filter((s) => s.event_reference_id === eventReferenceId);
  if (matched.length === 0) return [];

  const records = await getRecordsForSessions(matched.map((s) => s.id));
  const settings = await getAttendanceSettings();

  return matched.map((s) => {
    const recs = records.filter((r) => r.session_id === s.id);
    const stats = computeAttendanceSummary(recs, new Map([[s.id, { status: s.status }]]), settings);
    const breakdownByCategory: Record<ParticipantType, number> = {
      beneficiary: 0,
      women_participant: 0,
      staff: 0,
      volunteer: 0,
    };
    const attended = recs.filter((r) => r.status === "present" || r.status === "late").length;
    breakdownByCategory[s.participant_category] = attended;

    return {
      eventReferenceId,
      eventTitle: s.event_title,
      sessionId: s.id,
      sessionCode: s.session_code,
      sessionDate: s.session_date,
      sessionStatus: s.status,
      expectedParticipants: s.expected_count ?? stats.expectedCount,
      actualAttendedParticipants: attended,
      staffParticipants: s.participant_category === "staff" ? attended : 0,
      volunteerParticipants: s.participant_category === "volunteer" ? attended : 0,
      breakdownByCategory,
      stats,
    };
  });
}


