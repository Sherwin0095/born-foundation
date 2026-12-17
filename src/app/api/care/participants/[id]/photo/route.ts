import { NextResponse } from "next/server";
import { requireCareApiSession } from "@/lib/care/server/auth";
import {
  getParticipantById,
  readPrivateParticipantPhoto,
  savePrivateParticipantPhoto,
} from "@/lib/care/server/participants-repo";
import { isSameOriginOrLocal } from "@/lib/care/security";

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireCareApiSession("view_beneficiaries");
  if (gate.errorResponse) return gate.errorResponse;

  const { id } = await context.params;
  const photo = await readPrivateParticipantPhoto(gate.user, id);
  if (!photo) {
    return NextResponse.json({ error: "Photograph not found." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(photo.buffer), {
    status: 200,
    headers: {
      "Content-Type": photo.mimeType,
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginOrLocal(request)) {
    return NextResponse.json({ error: "Cross-origin upload rejected." }, { status: 403 });
  }
  const gate = await requireCareApiSession("manage_beneficiaries");
  if (gate.errorResponse) return gate.errorResponse;

  const { id } = await context.params;
  const participant = await getParticipantById(gate.user, id);
  if (!participant) {
    return NextResponse.json({ error: "Participant not found or outside assigned scope." }, { status: 404 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Attach a JPEG, PNG, or WebP photograph." }, { status: 400 });
    }
    if (!ALLOWED_MIME.has(file.type)) {
      return NextResponse.json({ error: "Only JPEG, PNG, and WebP photographs are permitted." }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_BYTES) {
      return NextResponse.json({ error: "Photograph size must be between 1 byte and 2 MB." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const key = await savePrivateParticipantPhoto(gate.user, id, file.type, buffer);
    return NextResponse.json({ photo_storage_key: key }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save photograph." },
      { status: 400 }
    );
  }
}
