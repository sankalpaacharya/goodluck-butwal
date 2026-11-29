import { NextResponse } from "next/server";
import { requireActor } from "@/lib/auth/session";
import { assetByPublicId } from "@/features/media/queries";
import { requireOwnership, requirePermission } from "@/lib/auth/rbac";
import { finishUpload, PART_SIZE, pollUpload, readUpload, uploadedParts, uploadPart } from "@/lib/integrations/media-upload";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

async function sessionFor(context: Context) {
  const actor = await requireActor();
  requirePermission(actor, "media", "create");
  const { id } = await context.params;
  const session = await readUpload(id);
  if (!session || session.actorId !== actor.id) return null;
  const existing = await assetByPublicId(session.publicId, session.resourceType);
  if (existing) requireOwnership(actor, existing);
  return { id, session };
}

export async function PUT(request: Request, context: Context) {
  const found = await sessionFor(context);
  if (!found) return NextResponse.json({ ok: false, error: "This upload expired. Retry the file." }, { status: 404 });
  if (request.headers.get("origin") !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const length = Number(request.headers.get("content-length"));
  if (!length || length > PART_SIZE) return new Response(null, { status: 413 });
  try {
    const data = await uploadPart(found.session, Number(new URL(request.url).searchParams.get("part")), await request.arrayBuffer());
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    console.error("media upload failed", { step: "chunk", reason: (error as Error).message });
    return NextResponse.json({ ok: false, error: "This upload chunk failed. Retry the file." }, { status: 400 });
  }
}

export async function POST(request: Request, context: Context) {
  const found = await sessionFor(context);
  if (!found) return NextResponse.json({ ok: false, error: "This upload expired. Retry the file." }, { status: 404 });
  if (request.headers.get("origin") !== new URL(request.url).origin) return new Response(null, { status: 403 });
  try {
    const parts = uploadedParts.parse(await request.json());
    const session = await finishUpload(found.id, found.session, parts, new URL(request.url).origin);
    return NextResponse.json({ ok: true, data: { stage: session.stage, publicId: session.publicId } });
  } catch (error) {
    console.error("media upload failed", { step: "finish", reason: (error as Error).message });
    return NextResponse.json({ ok: false, error: "The file could not be processed. Check its format and try again." }, { status: 400 });
  }
}

export async function GET(_request: Request, context: Context) {
  const found = await sessionFor(context);
  if (!found) return NextResponse.json({ ok: false, error: "This upload expired. Retry the file." }, { status: 404 });
  try {
    const session = await pollUpload(found.id, found.session);
    return NextResponse.json({ ok: true, data: { stage: session.stage, publicId: session.publicId } });
  } catch (error) {
    console.error("media upload failed", { step: "poll", reason: (error as Error).message });
    return NextResponse.json({ ok: false, error: "The video could not be processed. Check its format and try again." }, { status: 400 });
  }
}
