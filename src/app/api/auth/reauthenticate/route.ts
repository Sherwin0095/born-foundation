import { NextResponse } from "next/server";
import { z } from "zod";
import {
  attachCareReauthCookie,
  authenticateCareUser,
  requireCareApiSession,
} from "@/lib/care/server/auth";
import { isSameOriginOrLocal } from "@/lib/care/security";

const schema = z.object({
  password: z.string().min(1),
});

export async function POST(request: Request) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const gate = await requireCareApiSession();
  if (gate.errorResponse) return gate.errorResponse;

  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Password is required." }, { status: 400 });
    }
    const { user } = await authenticateCareUser(gate.user.email, parsed.data.password);
    if (!user) {
      return NextResponse.json({ error: "Password verification failed." }, { status: 401 });
    }
    const res = NextResponse.json({ verified: true });
    attachCareReauthCookie(res, gate.user.id);
    return res;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
