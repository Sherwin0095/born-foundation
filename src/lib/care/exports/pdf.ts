// ============================================================
// BORN CARE — ZERO-DEPENDENCY PDF 1.4 REPORT GENERATOR
// Produces multi-page A4 landscape PDF documents with BORN
// FOUNDATION headers, reporting period, calculation rules,
// summary line, and tabular rows.
// ============================================================

import { formatKolkataTimestamp } from "../timezone";

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function truncateText(input: string, maxChars: number): string {
  if (input.length <= maxChars) return input;
  if (maxChars <= 3) return input.slice(0, maxChars);
  return `${input.slice(0, maxChars - 2)}..`;
}

export interface PdfReportInput {
  title: string;
  periodLabel: string;
  generatedAt: string;
  calculationRules: string;
  summaryText?: string | null;
  columns: { key: string; label: string }[];
  rows: Record<string, string | number | null>[];
}

export function buildReportPdfBuffer(report: PdfReportInput): Buffer {
  // A4 Landscape: 842 x 595 pt
  const pageWidth = 842;
  const pageHeight = 595;
  const margin = 36;
  const usableWidth = pageWidth - margin * 2;
  const colCount = Math.max(1, report.columns.length);
  const colWidth = usableWidth / colCount;
  const maxCharsPerCell = Math.max(6, Math.floor(colWidth / 4.6));

  const pagesContent: string[] = [];
  let commands: string[] = [];
  let y = pageHeight - margin;

  const drawText = (text: string, x: number, yPos: number, font: "F1" | "F2", size: number, rgb = "0.15 0.20 0.18") => {
    commands.push(
      `BT /${font} ${size} Tf ${rgb} rg 1 0 0 1 ${x.toFixed(1)} ${yPos.toFixed(1)} Tm (${escapePdfText(text)}) Tj ET`
    );
  };

  const drawHeaderBlock = () => {
    drawText("BORN FOUNDATION - BORN CARE Attendance Report", margin, y, "F2", 14, "0.157 0.341 0.275");
    y -= 18;
    drawText(report.title, margin, y, "F2", 11);
    y -= 14;
    drawText(`Reporting Period: ${report.periodLabel}`, margin, y, "F1", 8.5, "0.35 0.40 0.38");
    y -= 12;
    drawText(`Generated: ${formatKolkataTimestamp(report.generatedAt)}`, margin, y, "F1", 8.5, "0.35 0.40 0.38");
    y -= 12;
    drawText(truncateText(`Rules: ${report.calculationRules}`, 145), margin, y, "F1", 8, "0.35 0.40 0.38");
    y -= 14;
    if (report.summaryText) {
      drawText(truncateText(report.summaryText, 145), margin, y, "F2", 8.5);
      y -= 16;
    } else {
      y -= 4;
    }
  };

  const drawTableHeader = () => {
    commands.push(`0.157 0.341 0.275 rg ${margin} ${(y - 14).toFixed(1)} ${usableWidth} 18 re f`);
    report.columns.forEach((col, idx) => {
      const x = margin + 4 + idx * colWidth;
      drawText(truncateText(col.label, maxCharsPerCell), x, y - 9, "F2", 7.5, "1 1 1");
    });
    y -= 20;
  };

  drawHeaderBlock();

  if (report.rows.length === 0) {
    drawText("No matching records found for the selected reporting period.", margin, y - 8, "F1", 10);
    pagesContent.push(commands.join("\n"));
  } else {
    drawTableHeader();
    report.rows.forEach((row, idx) => {
      if (y < margin + 24) {
        pagesContent.push(commands.join("\n"));
        commands = [];
        y = pageHeight - margin;
        drawText(`BORN FOUNDATION - ${report.title} (continued)`, margin, y, "F2", 10, "0.157 0.341 0.275");
        y -= 18;
        drawTableHeader();
      }
      if (idx % 2 === 1) {
        commands.push(`0.965 0.973 0.965 rg ${margin} ${(y - 12).toFixed(1)} ${usableWidth} 16 re f`);
      }
      report.columns.forEach((col, colIdx) => {
        const x = margin + 4 + colIdx * colWidth;
        const val = String(row[col.key] ?? "-");
        drawText(truncateText(val, maxCharsPerCell), x, y - 8, "F1", 7.2);
      });
      y -= 16;
    });
    pagesContent.push(commands.join("\n"));
  }

  // Assemble PDF objects
  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  const fontRegularId = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const fontBoldId = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const pagesPlaceholderIdx = objects.length;
  objects.push(""); // placeholder for /Pages
  const pagesId = pagesPlaceholderIdx + 1;

  const pageIds: number[] = [];
  for (const content of pagesContent) {
    const streamLen = Buffer.byteLength(content, "utf-8");
    const contentId = addObj(`<< /Length ${streamLen} >>\nstream\n${content}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[pagesPlaceholderIdx] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  const chunks: string[] = ["%PDF-1.4\n"];
  const offsets: number[] = [0];
  let byteOffset = Buffer.byteLength(chunks[0], "utf-8");

  objects.forEach((objBody, i) => {
    offsets.push(byteOffset);
    const block = `${i + 1} 0 obj\n${objBody}\nendobj\n`;
    chunks.push(block);
    byteOffset += Buffer.byteLength(block, "utf-8");
  });

  const xrefOffset = byteOffset;
  chunks.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= objects.length; i++) {
    chunks.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  return Buffer.from(chunks.join(""), "utf-8");
}
