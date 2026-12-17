import { redirect } from "next/navigation";
import { getAttendanceSettings, listGroups, listProgrammes } from "@/lib/care/server/admin-repo";
import { getAssignedScopesForUser, getCurrentCareUser } from "@/lib/care/server/auth";
import { listParticipants } from "@/lib/care/server/participants-repo";
import { getTodayKolkataDate } from "@/lib/care/timezone";
import { BeneficiariesClient } from "@/components/care/BeneficiariesClient";

export const dynamic = "force-dynamic";

export default async function BeneficiariesPage() {
  const user = await getCurrentCareUser();
  if (!user) redirect("/login");
  const today = getTodayKolkataDate();

  const [participants, programmes, groups, settings, scopes] = await Promise.all([
    listParticipants(user, { status: "all" }),
    listProgrammes(false),
    listGroups(undefined, false),
    getAttendanceSettings(),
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
    <BeneficiariesClient
      user={user}
      today={today}
      initialParticipants={participants}
      programmes={scopedProgrammes}
      groups={scopedGroups}
      allowRealBeneficiaryEntry={settings.allow_real_beneficiary_entry}
    />
  );
}
