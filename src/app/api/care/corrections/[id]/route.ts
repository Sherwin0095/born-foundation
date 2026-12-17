import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCareApiSession } from "@/lib/care/server/auth";
import { reviewCorrection } from "@/lib/care/server/attendance-repo";
import { isSameOriginOrLocal } from "@/lib/care/security";

const schema = z.object({
  decision: z.enum(["approve", "reject"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const gate = await requireCareApiSession("approve_correction");
  if (gate.errorResponse) return gate.errorResponse;

  const { id } = await context.params;
  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Specify approve or reject." }, { status: 400 });
    }
    const correction = await reviewCorrection(gate.user, id, parsed.data.decision);
    return NextResponse.json({ correction });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unable to review correction." },
      { status: 400 }
    );
  }
}
