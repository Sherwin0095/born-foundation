import { NextResponse } from "next/server";
import { buildXlsxBuffer, parseFirstXlsxSheet } from "@/lib/care/exports/xlsx";
import { listGroups, listProgrammes } from "@/lib/care/server/admin-repo";
import { recordCareAuditEvent } from "@/lib/care/server/audit";
import { requireCareApiSession } from "@/lib/care/server/auth";
import { createParticipant } from "@/lib/care/server/participants-repo";
import { isSameOriginOrLocal } from "@/lib/care/security";
import { getTodayKolkataDate, isValidIsoDate } from "@/lib/care/timezone";
import type { ParticipantType } from "@/lib/care/types";

export async function GET() {
  const gate = await requireCareApiSession("import_beneficiaries");
  if (gate.errorResponse) return gate.errorResponse;

  const [programmes, groups] = await Promise.all([listProgrammes(false), listGroups(undefined, false)]);

  const refRows: (string | number | null)[][] = [];
  for (const p of programmes) {
    const pGroups = groups.filter((g) => g.programme_id === p.id);
    if (pGroups.length === 0) {
      refRows.push([p.code, p.name, p.participant_category, "", ""]);
    } else {
      for (const g of pGroups) {
        refRows.push([p.code, p.name, p.participant_category, g.code, g.name]);
      }
    }
  }

  const buffer = buildXlsxBuffer([
    {
      name: "Participants_Import",
      headers: [
        "full_name",
        "participant_type",
        "date_of_birth",
        "gender",
        "joining_date",
        "programme_code",
        "group_code",
        "guardian_contact_ref",
        "restricted_notes",
      ],
      rows: [
        [
          "Sample Beneficiary (Synthetic)",
          "beneficiary",
          "2015-06-15",
          "Female",
          getTodayKolkataDate(),
          programmes[0]?.code || "EDU-SUP",
          groups[0]?.code || "EDU-A",
          "Ref #SYN-100",
          "Replace or remove this sample row before uploading.",
        ],
      ],
    },
    {
      name: "Reference_Codes",
      headers: ["Programme Code", "Programme Name", "Category", "Group Code", "Group Name"],
      rows: refRows,
    },
  ]);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="born-care-beneficiary-import-template.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}

interface ImportRowInput {
  rowNumber: number;
  full_name: string;
  participant_type: string;
  date_of_birth: string | null;
  gender: string | null;
  joining_date: string;
  programme_code: string;
  group_code: string | null;
  guardian_contact_ref: string | null;
  restricted_notes: string | null;
}

export async function POST(request: Request) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin import rejected." }, { status: 403 });
  }
  const gate = await requireCareApiSession("import_beneficiaries");
  if (gate.errorResponse) return gate.errorResponse;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const isSynthetic = formData.get("is_synthetic") !== "false";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Select an Excel (.xlsx) file to import." }, { status: 400 });
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: "Import file size must be under 5 MB." }, { status: 400 });
    }

    const [programmes, groups] = await Promise.all([listProgrammes(false), listGroups(undefined, false)]);
    const progByCode = new Map(programmes.map((p) => [p.code.toUpperCase(), p]));
    const grpByCode = new Map(groups.map((g) => [g.code.toUpperCase(), g]));

    const buf = Buffer.from(await file.arrayBuffer());
    const matrix = parseFirstXlsxSheet(buf);
    if (matrix.length < 2) {
      return NextResponse.json({ error: "Workbook contains no data rows." }, { status: 400 });
    }

    const headers = matrix[0].map((h) => h.trim().toLowerCase());
    const parsedRows: ImportRowInput[] = [];
    for (let r = 1; r < matrix.length; r++) {
      const cells = matrix[r];
      const map: Record<string, string> = {};
      headers.forEach((key, idx) => {
        if (key) map[key] = (cells[idx] || "").trim();
      });
      if (!map.full_name && !map.programme_code) continue;
      parsedRows.push({
        rowNumber: r + 1,
        full_name: map.full_name || "",
        participant_type: (map.participant_type || "beneficiary").toLowerCase(),
        date_of_birth: map.date_of_birth || null,
        gender: map.gender || null,
        joining_date: map.joining_date || getTodayKolkataDate(),
        programme_code: (map.programme_code || "").toUpperCase(),
        group_code: map.group_code ? map.group_code.toUpperCase() : null,
        guardian_contact_ref: map.guardian_contact_ref || null,
        restricted_notes: map.restricted_notes || null,
      });
    }

    const today = getTodayKolkataDate();
    const errors: { row: number; name: string; error: string }[] = [];
    const createdCodes: string[] = [];

    for (const item of parsedRows) {
      if (item.full_name.length < 2) {
        errors.push({ row: item.rowNumber, name: item.full_name, error: "Full name is required (min 2 characters)." });
        continue;
      }
      if (!["beneficiary", "women_participant", "staff", "volunteer"].includes(item.participant_type)) {
        errors.push({ row: item.rowNumber, name: item.full_name, error: `Unknown participant_type '${item.participant_type}'.` });
        continue;
      }
      if (!isValidIsoDate(item.joining_date)) {
        errors.push({ row: item.rowNumber, name: item.full_name, error: `Invalid joining_date '${item.joining_date}'. Use YYYY-MM-DD.` });
        continue;
      }
      if (item.date_of_birth && (!isValidIsoDate(item.date_of_birth) || item.date_of_birth > today)) {
        errors.push({ row: item.rowNumber, name: item.full_name, error: `Invalid date_of_birth '${item.date_of_birth}'.` });
        continue;
      }
      const prog = progByCode.get(item.programme_code);
      if (!prog) {
        errors.push({ row: item.rowNumber, name: item.full_name, error: `Programme code '${item.programme_code}' not found.` });
        continue;
      }
      const grp = item.group_code ? grpByCode.get(item.group_code) : null;
      if (item.group_code && (!grp || grp.programme_id !== prog.id)) {
        errors.push({ row: item.rowNumber, name: item.full_name, error: `Group code '${item.group_code}' does not belong to '${prog.code}'.` });
        continue;
      }

      try {
        const res = await createParticipant(gate.user, {
          participant_type: item.participant_type as ParticipantType,
          full_name: item.full_name,
          date_of_birth: item.date_of_birth,
          gender: item.gender,
          joining_date: item.joining_date,
          primary_programme_id: prog.id,
          primary_group_id: grp?.id || null,
          guardian_contact_ref: item.guardian_contact_ref,
          restricted_notes: item.restricted_notes,
          is_synthetic: isSynthetic,
        });

        if (res.blockedBySafeguarding) {
          return NextResponse.json(
            { error: "Real beneficiary import is blocked while safeguarding synthetic-only mode is active." },
            { status: 403 }
          );
        }
        if (res.duplicateMatches && res.duplicateMatches.length > 0) {
          errors.push({
            row: item.rowNumber,
            name: item.full_name,
            error: `Skipped duplicate matching ${res.duplicateMatches[0].participant_code}.`,
          });
          continue;
        }
        if (res.participant) {
          createdCodes.push(res.participant.participant_code);
        }
      } catch (err) {
        errors.push({
          row: item.rowNumber,
          name: item.full_name,
          error: err instanceof Error ? err.message : "Failed to import row.",
        });
      }
    }

    await recordCareAuditEvent({
      actor: gate.user,
      action: "PARTICIPANTS_BULK_IMPORTED",
      entityType: "participant",
      entityId: "bulk-import",
      newValue: { importedCount: createdCodes.length, errorCount: errors.length },
    });

    return NextResponse.json({
      totalRowsProcessed: parsedRows.length,
      importedCount: createdCodes.length,
      createdCodes,
      errors,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to parse Excel workbook." },
      { status: 400 }
    );
  }
}
