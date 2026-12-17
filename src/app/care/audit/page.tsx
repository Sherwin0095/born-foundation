import { redirect } from "next/navigation";
import { listCareAuditEvents } from "@/lib/care/server/audit";
import { getCurrentCareUser } from "@/lib/care/server/auth";
import { hasCarePermission } from "@/lib/care/rbac";
import { AuditClient } from "@/components/care/AuditClient";
import { EmptyState } from "@/components/care/ui";

export const dynamic = "force-dynamic";

export default async function AuditHistoryPage() {
  const user = await getCurrentCareUser();
  if (!user) redirect("/login");
  if (!hasCarePermission(user.role, "view_audit_logs")) {
    return (
      <EmptyState
        title="Audit history restricted"
        description="Only Super Administrators, Management, and Auditors can inspect protected audit logs."
      />
    );
  }

  const events = await listCareAuditEvents({ limit: 200 });
  return <AuditClient initialEvents={events} />;
}
