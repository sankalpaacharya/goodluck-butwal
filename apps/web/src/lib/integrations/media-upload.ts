import { z } from "zod";
import { assetManifest, mediaBindings, readManifest, writeManifest } from "./media-storage";

export const PART_SIZE = 8 * 1024 * 1024;
const base = z.object({
  actorId: z.string(), publicId: z.string(), resourceType: z.enum(["image", "video"]),
  originalKey: z.string().startsWith("originals/"), filename: z.string(), mimeType: z.string(),
  size: z.number().int().positive(), expires: z.number(), uploadId: z.string(),
});
const sessionSchema = z.discriminatedUnion("stage", [
  base.extend({ stage: z.literal("uploading") }),
  base.extend({ stage: z.literal("processing"), streamId: z.string() }),
  base.extend({ stage: z.literal("ready"), manifest: assetManifest }),
]);
type UploadSession = z.infer<typeof sessionSchema>;
const sessionKey = (id: string) => `uploads/${id}.json`;

const imageType = z.enum(["image/jpeg", "image/png", "image/webp", "image/avif"]);

export const uploadRequest = z.object({
  resourceType: z.enum(["image", "video"]),
  folder: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).default("general"),
  publicId: z.string().min(1).max(300).optional(),
  filename: z.string().min(1).max(200),
  mimeType: z.enum([...imageType.options, "video/mp4", "video/webm"]),
  size: z.number().int().positive().max(30 * 1000 * 1000 * 1000),
}).refine((input) => input.mimeType.startsWith(`${input.resourceType}/`), { error: "File format does not match the upload", path: ["mimeType"] });

const FIELD_ERRORS: Record<string, string> = {
  folder: "That folder name is not allowed. Use lower case letters, numbers and hyphens.",
  mimeType: "Choose a JPEG, PNG, WebP or AVIF image, or an MP4 or WebM video.",
  size: "This file is empty or over the 30 GB limit.",
};

export function uploadRequestError(error: z.ZodError) {
  return FIELD_ERRORS[String(error.issues[0]?.path[0])] ?? "This upload request was not valid. Try again.";
}

async function saveSession(id: string, session: UploadSession) {
  await mediaBindings().bucket.put(sessionKey(id), JSON.stringify(session), {
    httpMetadata: { contentType: "application/json" },
  });
}

export async function readUpload(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const object = await mediaBindings().bucket.get(sessionKey(id));
  if (!object) return null;
  const session = sessionSchema.parse(await object.json());
  return session.expires > Date.now() ? session : null;
}

export async function beginUpload(input: z.infer<typeof uploadRequest>, actorId: string) {
  const id = crypto.randomUUID();
  const originalKey = `originals/${input.resourceType}/${id}`;
  const multipart = await mediaBindings().bucket.createMultipartUpload(originalKey, {
    httpMetadata: { contentType: input.mimeType },
  });
  await saveSession(id, {
    stage: "uploading", actorId, publicId: input.publicId ?? `goodluck/${input.folder}/${id}`,
    resourceType: input.resourceType, originalKey, filename: input.filename, mimeType: input.mimeType,
    size: input.size, expires: Date.now() + 60 * 60 * 1000, uploadId: multipart.uploadId,
  });
  return { id, endpoint: `/api/admin/media/upload/${id}`, partSize: PART_SIZE };
}

export async function uploadPart(session: UploadSession, part: number, body: ArrayBuffer) {
  if (session.stage !== "uploading") throw new Error("This upload is already complete.");
  const count = Math.ceil(session.size / PART_SIZE);
  const expected = part === count ? session.size - (count - 1) * PART_SIZE : PART_SIZE;
  if (!Number.isInteger(part) || part < 1 || part > count || body.byteLength !== expected) {
    throw new Error("The upload chunk has the wrong size. Retry the file.");
  }
  return mediaBindings().bucket.resumeMultipartUpload(session.originalKey, session.uploadId).uploadPart(part, body);
}

export const uploadedParts = z.array(z.object({ partNumber: z.number().int().positive(), etag: z.string().min(1) })).max(10000);

export async function finishUpload(id: string, session: UploadSession, parts: z.infer<typeof uploadedParts>, origin: string) {
  if (session.stage === "ready") return session;
  if (session.stage === "processing") return pollUpload(id, session);
  const { bucket } = mediaBindings();
  const lockKey = `uploads/${id}.lock`;
  const lock = await bucket.put(lockKey, "processing", { onlyIf: { etagDoesNotMatch: "*" } });
  if (!lock) throw new Error("This upload is already being processed.");
  try {
    const current = await readUpload(id);
    if (!current) throw new Error("This upload expired.");
    return await completeUpload(id, current, parts, origin);
  } finally {
    await bucket.delete(lockKey);
  }
}

async function publishManifest(manifest: z.infer<typeof assetManifest>) {
  const previous = await readManifest(manifest.resourceType, manifest.publicId);
  await writeManifest(manifest);
  const { bucket, stream } = mediaBindings();
  if (previous?.originalKey && previous.originalKey !== manifest.originalKey) {
    await bucket.delete(previous.originalKey);
  }
  if (previous?.stream && previous.stream.id !== manifest.stream?.id) {
    await stream.video(previous.stream.id).delete();
  }
}

async function completeUpload(id: string, session: UploadSession, parts: z.infer<typeof uploadedParts>, origin: string) {
  const { bucket, images, stream } = mediaBindings();
  if (session.stage === "ready") return session;
  if (session.stage === "processing") return pollUpload(id, session);
  const count = Math.ceil(session.size / PART_SIZE);
  if (parts.length !== count || parts.some((part, index) => part.partNumber !== index + 1)) {
    throw new Error("Some upload chunks are missing. Retry the file.");
  }
  let original = await bucket.get(session.originalKey);
  if (!original) {
    await bucket.resumeMultipartUpload(session.originalKey, session.uploadId).complete(parts);
    original = await bucket.get(session.originalKey);
  }
  if (!original || original.size !== session.size) throw new Error("The stored file size does not match the upload.");
  if (session.resourceType === "video") {
    const video = await stream.upload(`${origin}/media/source/${id}`, {
      creator: session.actorId, meta: { name: session.filename, publicId: session.publicId },
    });
    const processing: UploadSession = { ...session, stage: "processing", streamId: video.id };
    await saveSession(id, processing);
    return pollUpload(id, processing);
  }
  const info = await images.info(original.body);
  // The browser names the type from the file extension. The bytes decide what is stored.
  const format = imageType.safeParse(info.format);
  if (!format.success || !("width" in info)) throw new Error("This image format is not supported.");
  const manifest = assetManifest.parse({
    version: 1, publicId: session.publicId, resourceType: session.resourceType,
    originalKey: session.originalKey, filename: session.filename, mimeType: format.data,
    width: info.width, height: info.height, bytes: original.size, createdAt: new Date().toISOString(), stream: null,
  });
  await publishManifest(manifest);
  const ready: UploadSession = { ...session, stage: "ready", manifest };
  await saveSession(id, ready);
  return ready;
}

export async function pollUpload(id: string, session: UploadSession) {
  if (session.stage !== "processing") return session;
  const video = await mediaBindings().stream.video(session.streamId).details();
  if (video.status.state === "error") throw new Error("The video could not be processed. Check the file and retry.");
  if (!video.readyToStream) return session;
  const manifest = assetManifest.parse({
    version: 1, publicId: session.publicId, resourceType: "video", originalKey: session.originalKey,
    filename: session.filename, mimeType: session.mimeType, bytes: session.size,
    width: video.input.width, height: video.input.height, createdAt: new Date().toISOString(),
    stream: { id: video.id, hls: video.hlsPlaybackUrl, poster: video.thumbnail },
  });
  await publishManifest(manifest);
  const ready: UploadSession = { ...session, stage: "ready", manifest };
  await saveSession(id, ready);
  return ready;
}
