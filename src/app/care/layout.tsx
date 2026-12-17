import { redirect } from "next/navigation";
import { CareShell } from "@/components/care/CareShell";
import { getAttendanceSettings } from "@/lib/care/server/admin-repo";
import { getCurrentCareUser } from "@/lib/care/server/auth";
import { resolveCareDriver } from "@/lib/care/supabase/config";

export const dynamic = "force-dynamic";

export default async function CareLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentCareUser();
  if (!user) {
    redirect("/login");
  }

  const settings = await getAttendanceSettings();
  const backendDriver = resolveCareDriver();

  return (
    <CareShell
      user={user}
      backendDriver={backendDriver}
      allowRealBeneficiaryEntry={settings.allow_real_beneficiary_entry}
    >
      {children}
    </CareShell>
  );
}
