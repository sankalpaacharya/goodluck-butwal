import { mediaIdentity } from "@/lib/utils/media-url";
import { eq, inArray, or } from "drizzle-orm";
import { db } from "@/lib/database";
import { mediaAssets } from "@goodluck/db/schema";
import type { PickedMedia } from "@/features/media/components/media-picker";

// The picker needs the whole row to show a thumbnail for an image already attached.
export async function pickedMedia(ids: (string | null | undefined)[]): Promise<Record<string, PickedMedia>> {
  const wanted = [...new Set(ids.filter(Boolean) as string[])];
  if (wanted.length === 0) return {};

  const rows = await db
    .select({
      id: mediaAssets.id,
      kind: mediaAssets.kind,
      staticPath: mediaAssets.staticPath,
      cloudinaryPublicId: mediaAssets.cloudinaryPublicId,
      filename: mediaAssets.filename,
      altText: mediaAssets.altText,
    })
    .from(mediaAssets)
    .where(inArray(mediaAssets.id, wanted));

  return Object.fromEntries(rows.map((row) => [row.id, row]));
}

export async function mediaAlt(ids: (string | null | undefined)[]) {
  const wanted = [...new Set(ids.filter(Boolean) as string[])];
  if (wanted.length === 0) return new Map<string, string | null>();

  const rows = await db
    .select({ id: mediaAssets.id, altText: mediaAssets.altText })
    .from(mediaAssets)
    .where(inArray(mediaAssets.id, wanted));
  return new Map(rows.map((row) => [row.id, row.altText]));
}

export async function mediaIdByPath(path: string) {
  if (!path) return null;
  const publicId = mediaIdentity(path);
  const [row] = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(publicId ? or(eq(mediaAssets.cloudinaryPublicId, publicId), eq(mediaAssets.staticPath, path)) : eq(mediaAssets.staticPath, path));
  return row?.id ?? null;
}
