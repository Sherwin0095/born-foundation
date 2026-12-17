"use client";

import React, { useState } from "react";
import { Download, Printer, FileSpreadsheet, FileText } from "lucide-react";
import { Button, Card, EmptyState, Input, Select } from "@/components/care/ui";
import { hasCarePermission } from "@/lib/care/rbac";
import type { ReportResult, ReportType } from "@/lib/care/server/analytics-repo";
import type { CareGroup, CareParticipant, CareProgramme, CareStaffUser } from "@/lib/care/types";

const REPORT_TYPES: { value: ReportType; label: string }[] = [
  { value: "daily_register", label: "Daily Attendance Register" },
  { value: "weekly_summary", label: "Weekly Attendance Summary" },
  { value: "monthly_register", label: "Monthly Attendance Register" },
  { value: "individual_history", label: "Individual Attendance History" },
  { value: "programme_report", label: "Programme Attendance Report" },
  { value: "staff_report", label: "Staff Attendance Report" },
  { value: "volunteer_report", label: "Volunteer Participation Report" },
  { value: "absence_report", label: "Absence Report" },
  { value: "late_arrival_report", label: "Late Arrival Report" },
  { value: "correction_history", label: "Attendance Correction History" },
];

export function ReportsClient({
  user,
  initialReport,
  initialFromDate,
  initialToDate,
  programmes,
  groups,
  participants,
}: {
  user: CareStaffUser;
  initialReport: ReportResult;
  initialFromDate: string;
  initialToDate: string;
  programmes: CareProgramme[];
  groups: CareGroup[];
  participants: CareParticipant[];
}) {
  const [report, setReport] = useState<ReportResult>(initialReport);
  const [reportType, setReportType] = useState<ReportType>(initialReport.reportType);
  const [fromDate, setFromDate] = useState(initialFromDate);
  const [toDate, setToDate] = useState(initialToDate);
  const [programmeId, setProgrammeId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [participantId, setParticipantId] = useState("");
  const [loading, setLoading] = useState(false);

  function buildQuery(format = "json") {
    const params = new URLSearchParams({
      type: reportType,
      fromDate,
      toDate,
      format,
    });
    if (programmeId) params.set("programmeId", programmeId);
    if (groupId) params.set("groupId", groupId);
    if (participantId) params.set("participantId", participantId);
    return params.toString();
  }

  async function runReport() {
    setLoading(true);
    try {
      const res = await fetch(`/api/care/reports?${buildQuery("json")}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setReport(json.report);
      }
    } finally {
      setLoading(false);
    }
  }

  const canExport = hasCarePermission(user.role, "export_reports");
  const filteredGroups = programmeId ? groups.filter((g) => g.programme_id === programmeId) : groups;

  return (
    <div className="space-y-6">
      <div className="no-print bg-white rounded-xl border border-border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-main-text">Reports & Analytics</h1>
          <p className="text-xs sm:text-sm text-secondary-text mt-1">
            Generate registers, summaries, and protected exports from live database queries.
          </p>
        </div>

        {canExport && (
          <div className="flex flex-wrap items-center gap-2">
            <a href={`/api/care/reports?${buildQuery("pdf")}`}>
              <Button variant="outline" size="sm" type="button">
                <FileText className="w-4 h-4" />
                Export PDF
              </Button>
            </a>
            <a href={`/api/care/reports?${buildQuery("xlsx")}`}>
              <Button variant="outline" size="sm" type="button">
                <FileSpreadsheet className="w-4 h-4" />
                Export Excel
              </Button>
            </a>
            <a href={`/api/care/reports?${buildQuery("csv")}`}>
              <Button variant="outline" size="sm" type="button">
                <Download className="w-4 h-4" />
                Export CSV
              </Button>
            </a>
            <Button variant="gold" size="sm" type="button" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              Print Report
            </Button>
          </div>
        )}
      </div>

      {/* Filters */}
      <Card className="p-4 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div className="lg:col-span-2">
            <Select
              label="Report Type"
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportType)}
              options={REPORT_TYPES}
            />
          </div>
          <Input label="From Date" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          <Input label="To Date" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          <Select
            label="Programme"
            value={programmeId}
            onChange={(e) => {
              setProgrammeId(e.target.value);
              setGroupId("");
            }}
            options={[
              { value: "", label: "All Programmes" },
              ...programmes.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
          <Button onClick={runReport} disabled={loading} className="w-full">
            {loading ? "Loading..." : "Generate Report"}
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
          <Select
            label="Group / Batch (Optional)"
            value={groupId}
            onChange={(e) => setGroupId(e.target.value)}
            options={[
              { value: "", label: "All Groups" },
              ...filteredGroups.map((g) => ({ value: g.id, label: g.name })),
            ]}
          />
          <Select
            label="Individual Participant (Optional)"
            value={participantId}
            onChange={(e) => setParticipantId(e.target.value)}
            options={[
              { value: "", label: "All Participants" },
              ...participants.map((p) => ({ value: p.id, label: `${p.participant_code} — ${p.full_name}` })),
            ]}
          />
        </div>
      </Card>

      {/* Report Output */}
      <Card className="p-5 space-y-4">
        <div className="border-b border-border pb-3">
          <p className="text-xs font-bold uppercase tracking-wider text-forest-green">
            BORN FOUNDATION — BORN CARE
          </p>
          <h2 className="text-lg font-bold text-main-text mt-0.5">{report.title}</h2>
          <p className="text-xs text-secondary-text">Reporting Period: {report.periodLabel}</p>
          <p className="text-xs text-secondary-text mt-1">
            <strong>Calculation Rules:</strong> {report.calculationRules}
          </p>
        </div>

        {report.summary && (
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-surface-muted border border-border">
              <span className="text-secondary-text block">Expected</span>
              <strong className="text-sm text-main-text">{report.summary.expectedCount}</strong>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
              <span className="text-emerald-900 block">Present</span>
              <strong className="text-sm text-emerald-950">{report.summary.presentCount}</strong>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
              <span className="text-amber-900 block">Late</span>
              <strong className="text-sm text-amber-950">{report.summary.lateCount}</strong>
            </div>
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200">
              <span className="text-red-900 block">Absent</span>
              <strong className="text-sm text-red-950">{report.summary.absentCount}</strong>
            </div>
            <div className="p-2.5 rounded-lg bg-surface-muted border border-border">
              <span className="text-secondary-text block">Unmarked</span>
              <strong className="text-sm text-main-text">{report.summary.unmarkedCount}</strong>
            </div>
            <div className="p-2.5 rounded-lg bg-soft-sage/50 border border-soft-sage-dark">
              <span className="text-forest-green block">Attendance %</span>
              <strong className="text-sm text-forest-green-dark">
                {report.summary.attendancePercentage !== null ? `${report.summary.attendancePercentage}%` : "N/A"}
              </strong>
            </div>
          </div>
        )}

        {report.rows.length === 0 ? (
          <EmptyState
            title="No records found for this reporting period"
            description="Adjust the date range or programme filters and generate the report again."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-border text-secondary-text bg-surface-muted">
                  {report.columns.map((col) => (
                    <th key={col.key} className="py-2 px-2.5 font-semibold whitespace-nowrap">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {report.rows.map((row, idx) => (
                  <tr key={idx}>
                    {report.columns.map((col) => (
                      <td key={col.key} className="py-2 px-2.5">
                        {row[col.key] ?? "—"}
                      </td>
                    ))}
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
