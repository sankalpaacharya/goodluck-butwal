import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { R2Bucket, StreamBinding } from "@cloudflare/workers-types";
import { z } from "zod";
import { deliveryUrl } from "@/lib/utils/media-url";

export type ImageWidth = 320 | 640 | 960 | 1280 | 1920;
export type ResourceType = "image" | "video";

declare global {
  interface CloudflareEnv {
    MEDIA: R2Bucket;
    STREAM: StreamBinding;
  }
}

export const assetManifest = z.object({
  version: z.literal(1),
  publicId: z.string().min(1),
  resourceType: z.enum(["image", "video"]),
  originalKey: z.string().startsWith("originals/"),
  filename: z.string(),
  mimeType: z.string(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
  createdAt: z.string(),
  poster: z.string().regex(/^\/images\/(?:[\w-]+\/)*[\w-]+\.(?:webp|avif|png|jpe?g)$/i).optional(),
  stream: z.object({ id: z.string(), hls: z.string().url(), poster: z.string().url() }).nullable(),
});
export type AssetManifest = z.infer<typeof assetManifest>;
export type StoredAsset = {
  publicId: string;
  resourceType: ResourceType;
  filename: string;
  format: string;
  width: number;
  height: number;
  bytes: number;
  createdAt: string;
  secureUrl: string;
  posterUrl?: string;
};

export function mediaBindings() {
  const { MEDIA, STREAM, IMAGES } = getCloudflareContext().env;
  if (!IMAGES) throw new Error("Image processing is not configured.");
  return { bucket: MEDIA, stream: STREAM, images: IMAGES };
}

export function manifestKey(type: ResourceType, id: string) {
  return `catalog/${type}/${encodeURIComponent(id)}.json`;
}

export async function readManifest(type: ResourceType, id: string) {
  const object = await mediaBindings().bucket.get(manifestKey(type, id));
  return object ? assetManifest.parse(await object.json()) : null;
}

export async function writeManifest(asset: AssetManifest) {
  await mediaBindings().bucket.put(manifestKey(asset.resourceType, asset.publicId), JSON.stringify(asset), {
    httpMetadata: { contentType: "application/json" },
    customMetadata: { asset: JSON.stringify(asset) },
  });
}

export function imageUrl(id: string, width: ImageWidth = 960) {
  return `${deliveryUrl("image", id)}&width=${width}`;
}
function toAsset(asset: AssetManifest): StoredAsset {
  return {
    publicId: asset.publicId, resourceType: asset.resourceType, filename: asset.filename,
    format: asset.mimeType.split("/")[1] ?? "", width: asset.width, height: asset.height,
    bytes: asset.bytes, createdAt: asset.createdAt,
    ...(asset.poster || asset.stream ? { posterUrl: deliveryUrl("video", asset.publicId, "poster") } : {}),
    secureUrl: deliveryUrl(asset.resourceType, asset.publicId),
  };
}

export async function getAsset(type: ResourceType, id: string): Promise<StoredAsset | null> {
  const manifest = await readManifest(type, id);
  if (!manifest || !(await mediaBindings().bucket.head(manifest.originalKey))) return null;
  return toAsset(manifest);
}

export async function searchAssets(opts: { resourceType: ResourceType; q?: string; cursor?: string; limit?: number }) {
  const { bucket } = mediaBindings();
  const assets: AssetManifest[] = [];
  let cursor: string | undefined;
  do {
    const options = { prefix: `catalog/${opts.resourceType}/`, cursor, include: ["customMetadata"] };
    const page = await bucket.list(options);
    for (const object of page.objects) {
      if (!object.customMetadata?.asset) throw new Error("Media catalog metadata is missing");
      assets.push(assetManifest.parse(JSON.parse(object.customMetadata.asset)));
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const query = opts.q?.trim().toLowerCase() ?? "";
  const found = assets.filter((asset) => !query || asset.filename.toLowerCase().includes(query) || asset.publicId.toLowerCase().includes(query))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.publicId.localeCompare(b.publicId));
  const start = z.coerce.number().int().nonnegative().catch(0).parse(opts.cursor ?? 0);
  const limit = Math.min(opts.limit ?? 48, 100);
  return { assets: found.slice(start, start + limit).map(toAsset), total: found.length,
    cursor: start + limit < found.length ? String(start + limit) : null };
}

export async function destroyAsset(type: ResourceType, id: string) {
  const asset = await readManifest(type, id);
  if (!asset) return true;
  const { bucket, stream } = mediaBindings();
  if (asset.stream) await stream.video(asset.stream.id).delete();
  await bucket.delete([asset.originalKey, manifestKey(type, id)]);
  return true;
}
