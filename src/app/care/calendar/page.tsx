import { redirect } from "next/navigation";
import { listGroups, listProgrammes } from "@/lib/care/server/admin-repo";
import { getCalendarMonthData } from "@/lib/care/server/analytics-repo";
import { getAssignedScopesForUser, getCurrentCareUser } from "@/lib/care/server/auth";
import { listParticipants } from "@/lib/care/server/participants-repo";
import { getTodayKolkataDate } from "@/lib/care/timezone";
import { CalendarClient } from "@/components/care/CalendarClient";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const user = await getCurrentCareUser();
  if (!user) redirect("/login");
  const currentMonth = getTodayKolkataDate().slice(0, 7);

  const [calendarData, programmes, groups, participants, scopes] = await Promise.all([
    getCalendarMonthData(user, { month: currentMonth }),
    listProgrammes(false),
    listGroups(undefined, false),
    listParticipants(user, { status: "all" }),
    getAssignedScopesForUser(user),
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

  return (
    <CalendarClient
      initialData={calendarData}
      programmes={scopedProgrammes}
      groups={scopedGroups}
      participants={participants}
    />
  );
}
