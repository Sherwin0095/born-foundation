import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp, isSameOriginOrLocal, maskEmail } from "@/lib/care/security";
import { attachCareSessionCookie, authenticateCareUser } from "@/lib/care/server/auth";
import { recordCareAuditEvent } from "@/lib/care/server/audit";
import { resolveCareDriver } from "@/lib/care/supabase/config";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid staff email address."),
  password: z.string().min(1, "Enter your password."),
});

export async function POST(request: Request) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin sign-in rejected." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rate = checkRateLimit(`care-login:${ip}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Wait one minute before trying again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  try {
    resolveCareDriver();
  } catch {
    return NextResponse.json(
      {
        error:
          "BORN CARE database is not configured in this deployment. Add NEXT_PUBLIC_CARE_SUPABASE_URL, NEXT_PUBLIC_CARE_SUPABASE_ANON_KEY, CARE_SUPABASE_SERVICE_ROLE_KEY, and NEXT_PUBLIC_CARE_OFFLINE_MODE=false in Vercel environment variables.",
      },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter a valid staff email and password." }, { status: 400 });
    }

    const { user, error } = await authenticateCareUser(parsed.data.email, parsed.data.password);
    if (!user) {
      await recordCareAuditEvent({
        action: "AUTH_LOGIN_FAILED",
        entityType: "auth",
        entityId: maskEmail(parsed.data.email),
        reason: `Failed sign-in attempt for ${maskEmail(parsed.data.email)}`,
        ipAddress: ip,
      });
      return NextResponse.json({ error: error || "Invalid email address or password." }, { status: 401 });
    }

    await recordCareAuditEvent({
      actor: user,
      action: "AUTH_LOGIN_SUCCESS",
      entityType: "auth",
      entityId: user.id,
      reason: `Signed in (${user.role})`,
      ipAddress: ip,
    });

    const response = NextResponse.json({ user }, { status: 200 });
    attachCareSessionCookie(response, user);
    return response;
  } catch (err) {
    console.error("[BORN CARE Login Error]", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: "Unable to process sign-in request." }, { status: 400 });
  }
}
