import { NextResponse } from "next/server";
import { getCalendarMonthData } from "@/lib/care/server/analytics-repo";
import { requireCareApiSession } from "@/lib/care/server/auth";
import { getTodayKolkataDate } from "@/lib/care/timezone";

export async function GET(request: Request) {
  const gate = await requireCareApiSession("view_sessions");
  if (gate.errorResponse) return gate.errorResponse;

  const url = new URL(request.url);
  const month = url.searchParams.get("month") || getTodayKolkataDate().slice(0, 7);
  const programmeId = url.searchParams.get("programmeId") || undefined;
  const groupId = url.searchParams.get("groupId") || undefined;
  const participantId = url.searchParams.get("participantId") || undefined;
  const status = url.searchParams.get("status") || undefined;
  const sessionType = url.searchParams.get("sessionType") || undefined;

  const data = await getCalendarMonthData(gate.user, {
    month,
    programmeId,
    groupId,
    participantId,
    status,
    sessionType,
  });

  return NextResponse.json(data);
}
