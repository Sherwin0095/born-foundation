import { redirect } from "next/navigation";
import { listGroups, listProgrammes } from "@/lib/care/server/admin-repo";
import { listCorrections, listSessions } from "@/lib/care/server/attendance-repo";
import { getAssignedScopesForUser, getCurrentCareUser } from "@/lib/care/server/auth";
import { getTodayKolkataDate } from "@/lib/care/timezone";
import { AttendanceClient } from "@/components/care/AttendanceClient";
import { EmptyState } from "@/components/care/ui";

export const dynamic = "force-dynamic";

export default async function StaffVolunteerAttendancePage() {
  const user = await getCurrentCareUser();
  if (!user) redirect("/login");
  const today = getTodayKolkataDate();

  const [programmes, groups, staffSessions, volunteerSessions, corrections, scopes] = await Promise.all([
    listProgrammes(false),
    listGroups(undefined, false),
    listSessions(user, { participantCategory: "staff" }),
    listSessions(user, { participantCategory: "volunteer" }),
    listCorrections(user),
    getAssignedScopesForUser(user),
  ]);

  const svProgrammes = programmes
    .filter((p) => p.participant_category === "staff" || p.participant_category === "volunteer")
    .filter((p) => scopes.unrestricted || scopes.groupIdsByProgramme.has(p.id));

  const svProgIds = new Set(svProgrammes.map((p) => p.id));
  const svGroups = groups.filter((g) => svProgIds.has(g.programme_id));
  const combinedSessions = [...staffSessions, ...volunteerSessions].sort((a, b) =>
    b.session_date.localeCompare(a.session_date)
  );

  if (svProgrammes.length === 0) {
    return (
      <EmptyState
        title="No staff or volunteer programmes assigned"
        description="Your account is scoped to beneficiary programmes only, or no staff/volunteer programmes are active."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-soft-sage/50 border border-soft-sage-dark rounded-xl px-4 py-3 text-xs text-forest-green-dark">
        <strong>Separated Staff & Volunteer Register:</strong> Records created here are tracked separately from children and women beneficiary statistics. No payroll, biometric, or location tracking is active.
      </div>
      <AttendanceClient
        user={user}
        today={today}
        programmes={svProgrammes}
        groups={svGroups}
        initialSessions={combinedSessions}
        initialCorrections={corrections}
        initialSessionId={combinedSessions[0]?.id || null}
        initialTab="marking"
      />
    </div>
  );
}
