import { redirect } from "next/navigation";
import { listGroups, listProgrammes } from "@/lib/care/server/admin-repo";
import { listCorrections, listSessions } from "@/lib/care/server/attendance-repo";
import { getAssignedScopesForUser, getCurrentCareUser } from "@/lib/care/server/auth";
import { getTodayKolkataDate } from "@/lib/care/timezone";
import { AttendanceClient } from "@/components/care/AttendanceClient";

export const dynamic = "force-dynamic";

export default async function DailyAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ sessionId?: string; tab?: string }>;
}) {
  const user = await getCurrentCareUser();
  if (!user) redirect("/login");
  const resolvedParams = await searchParams;
  const today = getTodayKolkataDate();

  const [programmes, groups, sessions, corrections, scopes] = await Promise.all([
    listProgrammes(false),
    listGroups(undefined, false),
    listSessions(user),
    listCorrections(user),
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
    <AttendanceClient
      user={user}
      today={today}
      programmes={scopedProgrammes}
      groups={scopedGroups}
      initialSessions={sessions}
      initialCorrections={corrections}
      initialSessionId={resolvedParams.sessionId || sessions[0]?.id || null}
      initialTab={resolvedParams.tab === "corrections" ? "corrections" : "marking"}
    />
  );
}
