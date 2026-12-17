import { NextResponse } from "next/server";
import { z } from "zod";
import { processExternalDeviceCheckIn } from "@/lib/care/server/attendance-repo";
import { checkRateLimit, getClientIp } from "@/lib/care/security";

const deviceSchema = z.object({
  sessionId: z.string().min(1),
  badgeToken: z.string().min(6).max(128),
  action: z.enum(["check_in", "check_out"]),
  eventTimestampIso: z.string().optional(),
  deviceMethod: z.enum(["qr_ready_interface", "rfid_ready_interface", "external_api"]),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`care-device:${ip}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const authHeader = request.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  if (!token) {
    return NextResponse.json({ error: "Device bearer token required." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = deviceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid device check-in payload." }, { status: 400 });
    }

    const result = await processExternalDeviceCheckIn(token, parsed.data);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Device check-in failed.";
    const status = msg.startsWith("UNAUTHORISED:") ? 401 : msg.startsWith("CONFLICT:") ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
