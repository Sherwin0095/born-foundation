"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AttendanceStatusBadge, Badge, Card, EmptyState, Input, Select } from "@/components/care/ui";
import type { getCalendarMonthData } from "@/lib/care/server/analytics-repo";
import type { CareGroup, CareParticipant, CareProgramme } from "@/lib/care/types";

type CalendarPayload = Awaited<ReturnType<typeof getCalendarMonthData>>;

export function CalendarClient({
  initialData,
  programmes,
  groups,
  participants,
}: {
  initialData: CalendarPayload;
  programmes: CareProgramme[];
  groups: CareGroup[];
  participants: CareParticipant[];
}) {
  const [data, setData] = useState<CalendarPayload>(initialData);
  const [month, setMonth] = useState(initialData.month);
  const [programmeId, setProgrammeId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [participantId, setParticipantId] = useState("");
  const [status, setStatus] = useState("all");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function applyFilters(next: {
    month?: string;
    programmeId?: string;
    groupId?: string;
    participantId?: string;
    status?: string;
  }) {
    const m = next.month ?? month;
    const p = next.programmeId ?? programmeId;
    const g = next.groupId ?? groupId;
    const pt = next.participantId ?? participantId;
    const st = next.status ?? status;

    setLoading(true);
    try {
      const params = new URLSearchParams({ month: m });
      if (p) params.set("programmeId", p);
      if (g) params.set("groupId", g);
      if (pt) params.set("participantId", pt);
      if (st !== "all") params.set("status", st);
      const res = await fetch(`/api/care/calendar?${params.toString()}`, { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }

  const filteredGroups = programmeId ? groups.filter((g) => g.programme_id === programmeId) : groups;
  const daySessions = selectedDay ? data.sessions.filter((s) => s.session_date === selectedDay) : [];

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-border p-5">
        <h1 className="text-xl sm:text-2xl font-bold text-main-text">Attendance Calendar & History</h1>
        <p className="text-xs sm:text-sm text-secondary-text mt-1">
          Inspect monthly attendance, holiday closures, unmarked registers vs absences, and individual history.
        </p>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <Input
            label="Month"
            type="month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              applyFilters({ month: e.target.value });
            }}
          />
          <Select
            label="Programme"
            value={programmeId}
            onChange={(e) => {
              setProgrammeId(e.target.value);
              setGroupId("");
              applyFilters({ programmeId: e.target.value, groupId: "" });
            }}
            options={[
              { value: "", label: "All Programmes" },
              ...programmes.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
          <Select
            label="Group"
            value={groupId}
            onChange={(e) => {
              setGroupId(e.target.value);
              applyFilters({ groupId: e.target.value });
            }}
            options={[
              { value: "", label: "All Groups" },
              ...filteredGroups.map((g) => ({ value: g.id, label: g.name })),
            ]}
          />
          <Select
            label="Individual Participant"
            value={participantId}
            onChange={(e) => {
              setParticipantId(e.target.value);
              applyFilters({ participantId: e.target.value });
            }}
            options={[
              { value: "", label: "All Participants" },
              ...participants.map((p) => ({ value: p.id, label: `${p.participant_code} — ${p.full_name}` })),
            ]}
          />
          <Select
            label="Status Filter"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              applyFilters({ status: e.target.value });
            }}
            options={[
              { value: "all", label: "All Statuses" },
              { value: "present", label: "Present" },
              { value: "late", label: "Late" },
              { value: "absent", label: "Absent" },
              { value: "authorised_leave", label: "Authorised Leave" },
              { value: "excused", label: "Excused" },
              { value: "unmarked", label: "Unmarked" },
            ]}
          />
        </div>
        {loading && <p className="text-xs text-forest-green mt-2">Refreshing calendar...</p>}
      </Card>

      {/* Monthly Day Grid */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-bold text-main-text">Monthly Register Grid ({data.month})</h2>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <Badge variant="success">Present / Late</Badge>
            <Badge variant="danger">Absent</Badge>
            <Badge variant="neutral">Unmarked (Distinct from Absent)</Badge>
            <Badge variant="gold">Holiday</Badge>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
          {data.days.map((d) => {
            const isSelected = selectedDay === d.date;
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => setSelectedDay(d.date)}
                className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer min-h-24 flex flex-col justify-between ${
                  isSelected
                    ? "border-forest-green bg-soft-sage/40"
                    : d.holiday
                    ? "border-warm-gold bg-warm-gold/10"
                    : "border-border bg-white hover:bg-surface-muted"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-main-text">{d.date.slice(8)}</span>
                  {d.percentage !== null && (
                    <span className="text-[11px] font-semibold text-forest-green">{d.percentage}%</span>
                  )}
                </div>

                {d.holiday ? (
                  <p className="text-[11px] font-medium text-warm-gold-dark line-clamp-2">{d.holiday.title}</p>
                ) : d.sessionsCount === 0 ? (
                  <p className="text-[11px] text-secondary-text">No sessions</p>
                ) : (
                  <div className="text-[11px] space-y-0.5">
                    <p className="text-emerald-800 font-medium">P/L: {d.present + d.late}</p>
                    {d.absent > 0 && <p className="text-red-700 font-medium">Abs: {d.absent}</p>}
                    {d.unmarked > 0 && <p className="text-secondary-text">Unm: {d.unmarked}</p>}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </Card>

      {selectedDay && (
        <Card className="p-5">
          <h2 className="text-base font-bold text-main-text mb-3">Sessions on {selectedDay}</h2>
          {daySessions.length === 0 ? (
            <p className="text-sm text-secondary-text">No sessions recorded on {selectedDay}.</p>
          ) : (
            <ul className="space-y-2">
              {daySessions.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between p-3 rounded-lg border border-border bg-surface-muted/40 text-sm"
                >
                  <div>
                    <span className="font-semibold text-main-text">{s.title}</span>
                    <span className="text-xs text-secondary-text ml-2">({s.status})</span>
                  </div>
                  <Link
                    href={`/care/attendance?sessionId=${encodeURIComponent(s.id)}`}
                    className="text-xs font-semibold text-forest-green hover:underline"
                  >
                    Open Register
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {/* Individual History if participant selected */}
      {participantId && (
        <Card className="p-5">
          <h2 className="text-base font-bold text-main-text mb-3">Individual Attendance History</h2>
          {data.participantHistoryRows.length === 0 ? (
            <EmptyState
              title="No attendance records for this month"
              description="This participant has no recorded sessions in the selected month."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead>
                  <tr className="border-b border-border text-secondary-text">
                    <th className="py-2 pr-3 font-semibold">Date</th>
                    <th className="py-2 pr-3 font-semibold">Session</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 pr-3 font-semibold">Check In / Out</th>
                    <th className="py-2 font-semibold">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {data.participantHistoryRows.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-3 whitespace-nowrap">{row.date}</td>
                      <td className="py-2 pr-3">{row.sessionTitle}</td>
                      <td className="py-2 pr-3">
                        <AttendanceStatusBadge status={row.status} />
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {row.checkInTime || "—"} / {row.checkOutTime || "—"}
                      </td>
                      <td className="py-2">{row.reason || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Absence Patterns */}
      <Card className="p-5">
        <h2 className="text-base font-bold text-main-text mb-3">Absence Patterns (2+ Absences in {data.month})</h2>
        {data.absencePatterns.length === 0 ? (
          <p className="text-sm text-secondary-text">No repeated absences detected for the selected month.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.absencePatterns.map((ap) => (
              <div key={ap.participantId} className="p-3 rounded-lg border border-red-200 bg-red-50/50 text-xs">
                <p className="font-semibold text-main-text">{ap.fullName}</p>
                <p className="text-secondary-text">{ap.participantCode}</p>
                <p className="text-red-800 font-bold mt-1">{ap.absences} absences recorded</p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
