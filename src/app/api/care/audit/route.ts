import { NextResponse } from "next/server";
import { listCareAuditEvents } from "@/lib/care/server/audit";
import { requireCareApiSession } from "@/lib/care/server/auth";

export async function GET(request: Request) {
  const gate = await requireCareApiSession("view_audit_logs");
  if (gate.errorResponse) return gate.errorResponse;

  const url = new URL(request.url);
  const action = url.searchParams.get("action") || undefined;
  const entityType = url.searchParams.get("entityType") || undefined;
  const limit = Number(url.searchParams.get("limit") || "150");

  const events = await listCareAuditEvents({ action, entityType, limit });
  return NextResponse.json({ events });
}

export async function DELETE() {
  return NextResponse.json(
    { error: "Audit history is immutable and cannot be deleted." },
    { status: 405 }
  );
}

export async function PATCH() {
  return NextResponse.json(
    { error: "Audit history is immutable and cannot be modified." },
    { status: 405 }
  );
}
