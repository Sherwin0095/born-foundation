import { NextResponse } from "next/server";
import { getAttendanceSettings, listGroups, listProgrammes } from "@/lib/care/server/admin-repo";
import { getDashboardAnalytics } from "@/lib/care/server/analytics-repo";
import { getAssignedScopesForUser, requireCareApiSession } from "@/lib/care/server/auth";
import { isValidIsoDate } from "@/lib/care/timezone";
import type { ParticipantType } from "@/lib/care/types";

export async function GET(request: Request) {
  const gate = await requireCareApiSession("view_dashboard");
  if (gate.errorResponse) return gate.errorResponse;

  const url = new URL(request.url);
  const dateParam = url.searchParams.get("date");
  const programmeId = url.searchParams.get("programmeId");
  const categoryParam = url.searchParams.get("category") as ParticipantType | null;

  const date = dateParam && isValidIsoDate(dateParam) ? dateParam : undefined;
  const category: ParticipantType =
    categoryParam && ["beneficiary", "women_participant", "staff", "volunteer"].includes(categoryParam)
      ? categoryParam
      : "beneficiary";

  const [dashboard, programmes, groups, settings, scopes] = await Promise.all([
    getDashboardAnalytics(gate.user, { date, programmeId, category }),
    listProgrammes(false),
    listGroups(undefined, false),
    getAttendanceSettings(),
    getAssignedScopesForUser(gate.user),
  ]);

  const scopedProgrammes = scopes.unrestricted
    ? programmes
    : programmes.filter((p) => scopes.groupIdsByProgramme.has(p.id));

  const scopedGroups = scopes.unrestricted
    ? groups
    : groups.filter((g) => {
        if (!scopes.groupIdsByProgramme.has(g.programme_id)) return false;
        const allowed = scopes.groupIdsByProgramme.get(g.programme_id);
        return allowed === null || Boolean(allowed?.has(g.id));
      });

  return NextResponse.json({
    dashboard,
    programmes: scopedProgrammes,
    groups: scopedGroups,
    settings,
  });
}
