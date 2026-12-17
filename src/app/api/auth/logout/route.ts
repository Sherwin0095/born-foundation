import { NextResponse } from "next/server";
import { clearCareSessionCookies, getCurrentCareUser } from "@/lib/care/server/auth";
import { recordCareAuditEvent } from "@/lib/care/server/audit";
import { resolveCareDriver } from "@/lib/care/supabase/config";
import { createCareSupabaseServerClient } from "@/lib/care/supabase/server";

export async function POST() {
  const user = await getCurrentCareUser();
  if (user) {
    await recordCareAuditEvent({
      actor: user,
      action: "AUTH_LOGOUT",
      entityType: "auth",
      entityId: user.id,
    });
  }

  if (resolveCareDriver() === "supabase") {
    const sb = await createCareSupabaseServerClient();
    await sb?.auth.signOut();
  }

  const response = NextResponse.json({ success: true });
  clearCareSessionCookies(response);
  return response;
}
