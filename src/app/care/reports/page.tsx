import { redirect } from "next/navigation";
import { listGroups, listProgrammes } from "@/lib/care/server/admin-repo";
import { generateReport } from "@/lib/care/server/analytics-repo";
import { getAssignedScopesForUser, getCurrentCareUser } from "@/lib/care/server/auth";
import { listParticipants } from "@/lib/care/server/participants-repo";
import { hasCarePermission } from "@/lib/care/rbac";
import { addDaysIso, getTodayKolkataDate } from "@/lib/care/timezone";
import { ReportsClient } from "@/components/care/ReportsClient";
import { EmptyState } from "@/components/care/ui";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const user = await getCurrentCareUser();
  if (!user) redirect("/login");
  if (!hasCarePermission(user.role, "view_reports")) {
    return (
      <EmptyState
        title="Reports access restricted"
        description="Your role does not permit viewing organisational attendance reports."
      />
    );
  }

  const today = getTodayKolkataDate();
  const fromDate = addDaysIso(today, -6);

  const [initialReport, programmes, groups, participants, scopes] = await Promise.all([
    generateReport(user, { reportType: "daily_register", fromDate, toDate: today }),
    listProgrammes(true),
    listGroups(undefined, true),
    listParticipants(user, { status: "all" }),
    getAssignedScopesForUser(user),
  ]);

  const scopedProgrammes = scopes.unrestricted
    ? programmes
    : programmes.filter((p) => scopes.groupIdsByProgramme.has(p.id));

  return (
    <ReportsClient
      user={user}
      initialReport={initialReport}
      initialFromDate={fromDate}
      initialToDate={today}
      programmes={scopedProgrammes}
      groups={groups}
      participants={participants}
    />
  );
}
