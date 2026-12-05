import { NextResponse } from "next/server";
import { requireActor } from "@/lib/auth/session";
import { ForbiddenError, requireOwnership, requirePermission } from "@/lib/auth/rbac";
import { assetByPublicId } from "@/features/media/queries";
import { beginUpload, uploadRequest, uploadRequestError } from "@/lib/integrations/media-upload";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const actor = await requireActor();
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin) {
      return NextResponse.json({ ok: false, error: "This upload request was refused." }, { status: 403 });
    }
    const parsed = uploadRequest.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ ok: false, error: uploadRequestError(parsed.error) }, { status: 400 });
    const input = parsed.data;
    requirePermission(actor, "media", input.publicId ? "update" : "create");
    if (input.publicId) {
      const existing = await assetByPublicId(input.publicId, input.resourceType);
      if (!existing) return NextResponse.json({ ok: false, error: "That file could not be found." }, { status: 404 });
      requireOwnership(actor, existing);
      if (existing.kind === "static") return NextResponse.json({ ok: false, error: "This file ships with the site. Replace it in the repository instead." }, { status: 409 });
    }
    return NextResponse.json({ ok: true, data: await beginUpload(input, actor.id) });
  } catch (error) {
    if (error instanceof ForbiddenError) return NextResponse.json({ ok: false, error: error.message }, { status: 403 });
    console.error("media upload failed", { step: "start", reason: (error as Error).message });
    return NextResponse.json({ ok: false, error: "The upload could not be started. Try again." }, { status: 500 });
  }
}
