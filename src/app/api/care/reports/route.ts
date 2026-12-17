import { NextResponse } from "next/server";
import { buildReportPdfBuffer } from "@/lib/care/exports/pdf";
import { buildXlsxBuffer } from "@/lib/care/exports/xlsx";
import { generateReport, type ReportType } from "@/lib/care/server/analytics-repo";
import { recordCareAuditEvent } from "@/lib/care/server/audit";
import { requireCareApiSession } from "@/lib/care/server/auth";
import { escapeCsvCell } from "@/lib/care/security";
import { addDaysIso, getTodayKolkataDate, isValidIsoDate } from "@/lib/care/timezone";

const VALID_TYPES = new Set<ReportType>([
  "daily_register",
  "weekly_summary",
  "monthly_register",
  "individual_history",
  "programme_report",
  "staff_report",
  "volunteer_report",
  "absence_report",
  "late_arrival_report",
  "correction_history",
]);

export async function GET(request: Request) {
  const gate = await requireCareApiSession("view_reports");
  if (gate.errorResponse) return gate.errorResponse;

  const url = new URL(request.url);
  const reportTypeParam = (url.searchParams.get("type") || "daily_register") as ReportType;
  if (!VALID_TYPES.has(reportTypeParam)) {
    return NextResponse.json({ error: "Unsupported report type." }, { status: 400 });
  }

  const today = getTodayKolkataDate();
  const fromParam = url.searchParams.get("fromDate");
  const toParam = url.searchParams.get("toDate");
  const fromDate = fromParam && isValidIsoDate(fromParam) ? fromParam : addDaysIso(today, -6);
  const toDate = toParam && isValidIsoDate(toParam) ? toParam : today;
  const format = (url.searchParams.get("format") || "json").toLowerCase();

  if (format !== "json") {
    const exportGate = await requireCareApiSession("export_reports");
    if (exportGate.errorResponse) return exportGate.errorResponse;
  }

  const report = await generateReport(gate.user, {
    reportType: reportTypeParam,
    fromDate,
    toDate,
    programmeId: url.searchParams.get("programmeId") || undefined,
    groupId: url.searchParams.get("groupId") || undefined,
    participantId: url.searchParams.get("participantId") || undefined,
    statusFilter: url.searchParams.get("status") || undefined,
  });

  if (format === "json") {
    return NextResponse.json({ report });
  }

  await recordCareAuditEvent({
    actor: gate.user,
    action: "REPORT_EXPORTED",
    entityType: "report",
    entityId: `${reportTypeParam}:${format}`,
    newValue: { fromDate, toDate, rowCount: report.rows.length },
  });

  const safeFileBase = `born-care-${reportTypeParam}-${fromDate}-to-${toDate}`;

  if (format === "csv") {
    const lines: string[] = [];
    lines.push(escapeCsvCell("BORN FOUNDATION — BORN CARE Attendance Report"));
    lines.push(escapeCsvCell(report.title));
    lines.push(escapeCsvCell(`Reporting Period: ${report.periodLabel}`));
    lines.push(escapeCsvCell(`Calculation Rules: ${report.calculationRules}`));
    lines.push("");
    lines.push(report.columns.map((c) => escapeCsvCell(c.label)).join(","));
    for (const row of report.rows) {
      lines.push(report.columns.map((c) => escapeCsvCell(row[c.key] ?? "")).join(","));
    }
    return new NextResponse(lines.join("\r\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeFileBase}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (format === "xlsx") {
    const buf = buildXlsxBuffer([
      {
        name: "Attendance_Report",
        headers: report.columns.map((c) => c.label),
        rows: report.rows.map((row) => report.columns.map((c) => row[c.key] ?? "")),
      },
      {
        name: "Report_Metadata",
        headers: ["Field", "Value"],
        rows: [
          ["Organisation", "BORN FOUNDATION — BORN CARE"],
          ["Report Title", report.title],
          ["Reporting Period", report.periodLabel],
          ["Generated At", report.generatedAt],
          ["Calculation Rules", report.calculationRules],
          [
            "Summary",
            report.summary
              ? `Expected ${report.summary.expectedCount}, Present ${report.summary.presentCount}, Late ${report.summary.lateCount}, Absent ${report.summary.absentCount}, Unmarked ${report.summary.unmarkedCount}, Attendance ${
                  report.summary.attendancePercentage !== null ? `${report.summary.attendancePercentage}%` : "N/A"
                }`
              : "N/A",
          ],
        ],
      },
    ]);

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${safeFileBase}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (format === "pdf") {
    const summaryText = report.summary
      ? `Summary: Expected ${report.summary.expectedCount} | Present ${report.summary.presentCount} | Late ${report.summary.lateCount} | Absent ${report.summary.absentCount} | Unmarked ${report.summary.unmarkedCount} | Attendance ${
          report.summary.attendancePercentage !== null ? `${report.summary.attendancePercentage}%` : "N/A"
        }`
      : null;

    const pdfBuf = buildReportPdfBuffer({
      title: report.title,
      periodLabel: report.periodLabel,
      generatedAt: report.generatedAt,
      calculationRules: report.calculationRules,
      summaryText,
      columns: report.columns,
      rows: report.rows,
    });

    return new NextResponse(new Uint8Array(pdfBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeFileBase}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json({ error: "Unsupported export format." }, { status: 400 });
}
