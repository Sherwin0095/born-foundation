import { redirect } from "next/navigation";
import { getAttendanceSettings, listGroups, listProgrammes } from "@/lib/care/server/admin-repo";
import { getDashboardAnalytics } from "@/lib/care/server/analytics-repo";
import { getAssignedScopesForUser, getCurrentCareUser } from "@/lib/care/server/auth";
import { DashboardClient } from "@/components/care/DashboardClient";

export const dynamic = "force-dynamic";

export default async function CareDashboardPage() {
  const user = await getCurrentCareUser();
  if (!user) redirect("/login");
  const [dashboard, programmes, groups, settings, scopes] = await Promise.all([
    getDashboardAnalytics(user),
    listProgrammes(false),
    listGroups(undefined, false),
    getAttendanceSettings(),
    getAssignedScopesForUser(user),
  ]);

  const scopedProgrammes = scopes.unrestricted
    ? programmes
    : programmes.filter((p) => scopes.groupIdsByProgramme.has(p.id));

  return (
    <DashboardClient
      initialDashboard={dashboard}
      programmes={scopedProgrammes}
      groupsCount={groups.length}
      timezone={settings.timezone}
    />
  );
}
