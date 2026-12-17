"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Users,
  CalendarCheck2,
  UserCheck,
  UserX,
  Clock,
  AlertTriangle,
  Percent,
  FileWarning,
  ClipboardCheck,
  CalendarOff,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, Select, SessionStatusBadge } from "@/components/care/ui";
import type { DashboardPayload } from "@/lib/care/server/analytics-repo";
import type { CareProgramme, ParticipantType } from "@/lib/care/types";

const CATEGORY_TABS: { value: ParticipantType; label: string }[] = [
  { value: "beneficiary", label: "Children & Beneficiaries" },
  { value: "women_participant", label: "Women Development" },
  { value: "staff", label: "Staff" },
  { value: "volunteer", label: "Volunteers" },
];

export function DashboardClient({
  initialDashboard,
  programmes,
  groupsCount,
  timezone,
}: {
  initialDashboard: DashboardPayload;
  programmes: CareProgramme[];
  groupsCount: number;
  timezone: string;
}) {
  const [data, setData] = useState<DashboardPayload>(initialDashboard);
  const [selectedDate, setSelectedDate] = useState(initialDashboard.selectedDate);
  const [selectedProgrammeId, setSelectedProgrammeId] = useState(initialDashboard.selectedProgrammeId || "");
  const [category, setCategory] = useState<ParticipantType>(initialDashboard.participantCategory);
  const [loading, setLoading] = useState(false);

  async function refreshDashboard(nextDate: string, nextProg: string, nextCat: ParticipantType) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ date: nextDate, category: nextCat });
      if (nextProg) params.set("programmeId", nextProg);
      const res = await fetch(`/api/care/overview?${params.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setData(json.dashboard);
      }
    } finally {
      setLoading(false);
    }
  }

  const categoryProgrammes = programmes.filter((p) => p.participant_category === category);

  const metrics = [
    { label: "Total Enrolled", value: data.totalEnrolledBeneficiaries, icon: Users, tone: "text-forest-green bg-soft-sage/60" },
    { label: "Expected Today", value: data.expectedToday, icon: CalendarCheck2, tone: "text-forest-green bg-soft-sage/40" },
    { label: "Present Today", value: data.presentToday, icon: UserCheck, tone: "text-emerald-800 bg-emerald-50" },
    { label: "Absent Today", value: data.absentToday, icon: UserX, tone: "text-red-800 bg-red-50" },
    { label: "Authorised Leave", value: data.authorisedLeaveToday, icon: CalendarOff, tone: "text-sky-800 bg-sky-50" },
    { label: "Late Arrivals", value: data.lateToday, icon: Clock, tone: "text-amber-800 bg-amber-50" },
    { label: "Unmarked", value: data.unmarkedToday, icon: AlertTriangle, tone: "text-secondary-text bg-surface-muted" },
    {
      label: "Attendance %",
      value: data.attendancePercentage !== null ? `${data.attendancePercentage}%` : "No data",
      icon: Percent,
      tone: "text-forest-green bg-warm-gold/20",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-main-text">Attendance Overview</h1>
          <p className="text-xs sm:text-sm text-secondary-text mt-1">
            Live database figures in {timezone}. Active groups: {groupsCount}. Categories are tracked separately.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/care/attendance">
            <Button size="sm">
              <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
              Mark Daily Attendance
            </Button>
          </Link>
          <Link href="/care/reports">
            <Button variant="outline" size="sm">
              View Reports
            </Button>
          </Link>
        </div>
      </div>

      {/* Category separation tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Participant category filter">
        {CATEGORY_TABS.map((tab) => {
          const active = category === tab.value;
          const catInfo = data.categoryTotals[tab.value];
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setCategory(tab.value);
                setSelectedProgrammeId("");
                refreshDashboard(selectedDate, "", tab.value);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
                active
                  ? "bg-forest-green text-white border-forest-green"
                  : "bg-white text-main-text border-border hover:bg-surface-muted"
              }`}
            >
              {tab.label} ({catInfo.enrolled})
            </button>
          );
        })}
      </div>

      {/* Date and Programme filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <Input
            label="Operational Date (IST)"
            type="date"
            value={selectedDate}
            onChange={(e) => {
              const v = e.target.value;
              setSelectedDate(v);
              refreshDashboard(v, selectedProgrammeId, category);
            }}
          />
          <Select
            label="Filter by Programme"
            value={selectedProgrammeId}
            onChange={(e) => {
              const v = e.target.value;
              setSelectedProgrammeId(v);
              refreshDashboard(selectedDate, v, category);
            }}
            options={[
              { value: "", label: "All Programmes in Category" },
              ...categoryProgrammes.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
          <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-secondary-text">
            {data.pendingCorrectionsCount > 0 && (
              <Link
                href="/care/attendance?tab=corrections"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold"
              >
                <FileWarning className="w-4 h-4" aria-hidden="true" />
                {data.pendingCorrectionsCount} Pending Correction{data.pendingCorrectionsCount === 1 ? "" : "s"}
              </Link>
            )}
            {loading && <span className="text-forest-green font-medium">Updating...</span>}
          </div>
        </div>
      </Card>

      {data.isHolidayToday && (
        <div className="p-4 rounded-xl bg-soft-sage/50 border border-soft-sage-dark text-sm text-forest-green-dark flex items-center justify-between gap-4">
          <div>
            <strong>Configured Holiday / Non-Working Day:</strong> {data.isHolidayToday.title} (
            {data.isHolidayToday.holiday_type.replace(/_/g, " ")}). Expected attendance today is 0.
          </div>
          <Badge variant="default">{data.isHolidayToday.holiday_date}</Badge>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {metrics.map((m) => (
          <Card key={m.label} className="p-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-medium text-secondary-text">{m.label}</span>
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${m.tone}`}>
                <m.icon className="w-4 h-4" aria-hidden="true" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-bold text-main-text">{m.value}</p>
          </Card>
        ))}
      </div>

      <p className="text-xs text-secondary-text bg-white px-4 py-2.5 rounded-lg border border-border">
        <strong>Active calculation rules:</strong> {data.calculationRuleSummary}
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 14-day Trend */}
        <Card className="p-5 lg:col-span-7">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-main-text">14-Day Attendance Trend</h2>
            <span className="text-xs text-secondary-text">Recorded sessions ending {data.selectedDate}</span>
          </div>

          {data.trends.every((t) => t.present + t.late + t.absent + t.unmarked === 0) ? (
            <EmptyState
              title="No sessions recorded in this 14-day window"
              description="Once staff mark sessions for this category, daily attendance bars will appear here."
            />
          ) : (
            <div className="space-y-2.5">
              {data.trends.map((t) => {
                const total = t.present + t.late + t.absent + t.unmarked;
                if (total === 0) return null;
                const pct = t.percentage ?? 0;
                return (
                  <div key={t.date} className="grid grid-cols-12 items-center gap-2 text-xs">
                    <span className="col-span-3 font-medium text-main-text">{t.date}</span>
                    <div className="col-span-6 h-3 bg-surface-muted rounded-full overflow-hidden border border-border">
                      <div
                        className="h-full bg-forest-green rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>
                    <span className="col-span-3 text-right font-semibold text-main-text">
                      {t.percentage !== null ? `${t.percentage}%` : "Unmarked"} ({t.present + t.late}/{total})
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Programme Breakdown */}
        <Card className="p-5 lg:col-span-5">
          <h2 className="text-base font-bold text-main-text mb-4">Programme Breakdown ({data.selectedDate})</h2>
          {data.programmeBreakdown.length === 0 ? (
            <EmptyState
              title="No programmes in this category"
              description="Create a programme in Settings to track attendance."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-border text-secondary-text">
                    <th className="py-2 pr-2 font-semibold">Programme</th>
                    <th className="py-2 px-2 font-semibold text-right">Enrolled</th>
                    <th className="py-2 px-2 font-semibold text-right">Present</th>
                    <th className="py-2 pl-2 font-semibold text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {data.programmeBreakdown.map((row) => (
                    <tr key={row.programmeId}>
                      <td className="py-2.5 pr-2 font-medium text-main-text">{row.programmeName}</td>
                      <td className="py-2.5 px-2 text-right">{row.enrolledCount}</td>
                      <td className="py-2.5 px-2 text-right">{row.presentCount + row.lateCount}</td>
                      <td className="py-2.5 pl-2 text-right font-semibold text-forest-green">
                        {row.percentage !== null ? `${row.percentage}%` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Recent Attendance Activity */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-main-text">Recent Attendance Activity</h2>
          <Link href="/care/attendance" className="text-xs font-semibold text-forest-green hover:underline">
            Open Daily Attendance
          </Link>
        </div>

        {data.recentSessions.length === 0 ? (
          <EmptyState
            title="No attendance sessions recorded yet"
            description="Create a session in Daily Attendance to start recording attendance."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead>
                <tr className="border-b border-border text-secondary-text">
                  <th className="py-2 pr-3 font-semibold">Date</th>
                  <th className="py-2 pr-3 font-semibold">Session</th>
                  <th className="py-2 pr-3 font-semibold">Programme</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 pr-3 font-semibold text-right">Present / Total</th>
                  <th className="py-2 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {data.recentSessions.map((sess) => (
                  <tr key={sess.id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap">{sess.session_date}</td>
                    <td className="py-2.5 pr-3 font-medium text-main-text">
                      {sess.title}
                      {sess.groupName && (
                        <span className="block text-xs text-secondary-text font-normal">{sess.groupName}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">{sess.programmeName}</td>
                    <td className="py-2.5 pr-3">
                      <SessionStatusBadge status={sess.status} />
                    </td>
                    <td className="py-2.5 pr-3 text-right">
                      {sess.summary.presentCount + sess.summary.lateCount} / {sess.summary.totalRecords}
                    </td>
                    <td className="py-2.5 text-right">
                      <Link
                        href={`/care/attendance?sessionId=${encodeURIComponent(sess.id)}`}
                        className="text-forest-green font-semibold hover:underline"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
