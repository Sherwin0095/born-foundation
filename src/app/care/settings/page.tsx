import { redirect } from "next/navigation";
import {
  getAttendanceSettings,
  listExternalDeviceTokens,
  listGroups,
  listHolidays,
  listProgrammes,
  listStaffAssignments,
  listStaffUsers,
} from "@/lib/care/server/admin-repo";
import { getCurrentCareUser } from "@/lib/care/server/auth";
import { hasCarePermission } from "@/lib/care/rbac";
import { SettingsClient } from "@/components/care/SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getCurrentCareUser();
  if (!user) redirect("/login");
  const canManageUsers = hasCarePermission(user.role, "manage_users");

  const [settings, programmes, groups, holidays, users, assignments, deviceTokens] = await Promise.all([
    getAttendanceSettings(),
    listProgrammes(true),
    listGroups(undefined, true),
    listHolidays(),
    canManageUsers ? listStaffUsers() : Promise.resolve([]),
    canManageUsers ? listStaffAssignments() : Promise.resolve([]),
    canManageUsers ? listExternalDeviceTokens() : Promise.resolve([]),
  ]);

  return (
    <SettingsClient
      user={user}
      initialSettings={settings}
      initialProgrammes={programmes}
      initialGroups={groups}
      initialHolidays={holidays}
      initialUsers={users}
      initialAssignments={assignments}
      deviceTokens={deviceTokens}
    />
  );
}
