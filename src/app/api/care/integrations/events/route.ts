import { NextResponse } from "next/server";
import { getEventAttendanceSummary } from "@/lib/care/server/analytics-repo";
import { requireCareApiSession } from "@/lib/care/server/auth";

export async function GET(request: Request) {
  const gate = await requireCareApiSession("view_sessions");
  if (gate.errorResponse) return gate.errorResponse;

  const url = new URL(request.url);
  const eventReferenceId = url.searchParams.get("eventReferenceId");
  if (!eventReferenceId) {
    return NextResponse.json({ error: "eventReferenceId query parameter is required." }, { status: 400 });
  }

  const summaries = await getEventAttendanceSummary(gate.user, eventReferenceId);
  return NextResponse.json({ eventReferenceId, summaries });
}
