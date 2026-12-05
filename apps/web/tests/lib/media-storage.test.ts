import { beforeEach, expect, test, vi } from "vitest";

const bindings = vi.hoisted(() => ({
  bucket: { get: vi.fn(), head: vi.fn(), put: vi.fn(), delete: vi.fn(), list: vi.fn(), createMultipartUpload: vi.fn(), resumeMultipartUpload: vi.fn() },
  stream: { upload: vi.fn(), video: vi.fn() },
  images: { info: vi.fn() },
}));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: { MEDIA: bindings.bucket, STREAM: bindings.stream, IMAGES: bindings.images } }) }));

const { readManifest, getAsset, searchAssets, manifestKey, destroyAsset } = await import("@/lib/integrations/media-storage");
const { beginUpload, finishUpload, PART_SIZE, uploadPart, uploadRequest } = await import("@/lib/integrations/media-upload");
const asset = {
  version: 1, publicId: "goodluck/team/fixture", resourceType: "image", originalKey: "originals/image/fixture",
  filename: "fixture.webp", mimeType: "image/webp", width: 640, height: 480, bytes: 500,
  createdAt: "2026-11-15T00:00:00.000Z", stream: null,
};

beforeEach(() => vi.resetAllMocks());

test("catalog parsing rejects invalid stored metadata", async () => {
  bindings.bucket.get.mockResolvedValue({ json: async () => ({ ...asset, width: "640" }) });
  await expect(readManifest("image", asset.publicId)).rejects.toThrow();
});

test("a recorded asset must have an existing original", async () => {
  bindings.bucket.get.mockResolvedValue({ json: async () => asset });
  bindings.bucket.head.mockResolvedValue(null);
  expect(await getAsset("image", asset.publicId)).toBeNull();
  bindings.bucket.head.mockResolvedValue({ size: 500 });
  expect(await getAsset("image", asset.publicId)).toMatchObject({ width: 640, height: 480, bytes: 500 });
});

test("library search reads catalog metadata and preserves chronological pagination", async () => {
  bindings.bucket.list.mockResolvedValue({ truncated: false, objects: [
    { customMetadata: { asset: JSON.stringify(asset) } },
    { customMetadata: { asset: JSON.stringify({ ...asset, publicId: "goodluck/team/newer", createdAt: "2026-11-16T00:00:00.000Z" }) } },
  ] });
  const first = await searchAssets({ resourceType: "image", q: "team", limit: 1 });
  expect(first.total).toBe(2);
  expect(first.assets[0].publicId).toBe("goodluck/team/newer");
  expect(first.cursor).toBe("1");
  expect(bindings.bucket.get).not.toHaveBeenCalled();
  const second = await searchAssets({ resourceType: "image", q: "team", limit: 1, cursor: first.cursor ?? undefined });
  expect(second.assets[0].publicId).toBe(asset.publicId);
  expect(second.cursor).toBeNull();
});

test("deleting a video removes its Stream copy and R2 original and manifest", async () => {
  const removeVideo = vi.fn();
  bindings.stream.video.mockReturnValue({ delete: removeVideo });
  bindings.bucket.get.mockResolvedValue({ json: async () => ({ ...asset, resourceType: "video", stream: {
    id: "video-id", hls: "https://customer.example.cloudflarestream.com/video/manifest/video.m3u8",
    poster: "https://customer.example.cloudflarestream.com/video/thumbnails/thumbnail.jpg",
  } }) });
  await destroyAsset("video", asset.publicId);
  expect(bindings.stream.video).toHaveBeenCalledWith("video-id");
  expect(removeVideo).toHaveBeenCalledOnce();
  expect(bindings.bucket.delete).toHaveBeenCalledWith([asset.originalKey, manifestKey("video", asset.publicId)]);
});

test("upload input enforces supported types and the file-size boundary", () => {
  const input = { resourceType: "video", filename: "film.mp4", mimeType: "video/mp4", size: 30_000_000_000 };
  expect(uploadRequest.safeParse(input).success).toBe(true);
  expect(uploadRequest.safeParse({ ...input, size: 30_000_000_001 }).success).toBe(false);
  expect(uploadRequest.safeParse({ ...input, mimeType: "image/png" }).success).toBe(false);
  expect(uploadRequest.safeParse({ ...input, folder: "../another" }).success).toBe(false);
});

test("upload sessions bind a fresh original to the actor and expire", async () => {
  bindings.bucket.createMultipartUpload.mockResolvedValue({ uploadId: "multipart-id" });
  const result = await beginUpload(uploadRequest.parse({ resourceType: "image", filename: "x.png", mimeType: "image/png", size: 100 }), "actor-id");
  expect(result.partSize).toBe(PART_SIZE);
  const session = JSON.parse(bindings.bucket.put.mock.calls[0][1]);
  expect(session.actorId).toBe("actor-id");
  expect(session.expires).toBeGreaterThan(Date.now());
  expect(session.originalKey).toBe(`originals/image/${result.id}`);
});

const session = {
  stage: "uploading", actorId: "actor-id", publicId: "goodluck/videos/film", resourceType: "video",
  originalKey: "originals/video/upload", filename: "film.mp4", mimeType: "video/mp4", size: 100,
  expires: Date.now() + 3600000, uploadId: "multipart-id",
} satisfies Parameters<typeof finishUpload>[1];

test("chunk upload rejects missing and incorrectly sized parts", async () => {
  await expect(uploadPart(session, 0, new ArrayBuffer(100))).rejects.toThrow();
  await expect(uploadPart(session, 1, new ArrayBuffer(99))).rejects.toThrow();
  expect(bindings.bucket.resumeMultipartUpload).not.toHaveBeenCalled();
});

test.each([false, true])("publishes an R2 video without Stream (replacing: %s)", async (replace) => {
  const id = "a7dfd32b-8744-46f5-87db-a973536a2341";
  const key = manifestKey("video", session.publicId);
  const previous = {
    ...asset, resourceType: "video", publicId: session.publicId, originalKey: "originals/video/previous",
    stream: { id: "old", hls: "https://example.org/old.m3u8", poster: "https://example.org/old.jpg" },
  };
  bindings.bucket.put.mockResolvedValue({ etag: "lock" });
  bindings.bucket.get.mockImplementation(async (name: string) => {
    if (name === `uploads/${id}.json`) return { json: async () => session };
    if (name === session.originalKey) return { size: 100, arrayBuffer: () => new Blob(["0000ftypisom"]).arrayBuffer() };
    return replace && name === key ? { json: async () => previous } : null;
  });
  const result = await finishUpload(id, session, [{ partNumber: 1, etag: "etag" }]);
  expect(result).toMatchObject({ stage: "ready", manifest: { stream: null, originalKey: session.originalKey, mimeType: "video/mp4" } });
  expect(bindings.bucket.put).toHaveBeenCalledWith(key, expect.any(String),
    expect.objectContaining({ customMetadata: { asset: JSON.stringify(result.stage === "ready" && result.manifest) } }));
  expect(bindings.stream.upload).not.toHaveBeenCalled();
  expect(bindings.stream.video).not.toHaveBeenCalled();
});

test("a mislabeled video is rejected before publishing a catalog", async () => {
  const id = "a7dfd32b-8744-46f5-87db-a973536a2341";
  bindings.bucket.put.mockResolvedValue({ etag: "lock" });
  bindings.bucket.get.mockImplementation(async (key: string) => key === `uploads/${id}.json`
    ? { json: async () => session } : { size: 100, arrayBuffer: () => new Blob(["plain text"]).arrayBuffer() });
  await expect(finishUpload(id, session, [{ partNumber: 1, etag: "etag" }])).rejects.toThrow("video format");
  expect(bindings.bucket.put.mock.calls.some(([key]) => key.startsWith("catalog/"))).toBe(false);
});

test("duplicate completion does not start another Stream ingest", async () => {
  bindings.bucket.put.mockResolvedValue(null);
  await expect(finishUpload("a7dfd32b-8744-46f5-87db-a973536a2341", session,
    [{ partNumber: 1, etag: "etag" }])).rejects.toThrow("already being processed");
  expect(bindings.stream.upload).not.toHaveBeenCalled();
});

test("a ready upload can be retried without writing or ingesting again", async () => {
  const ready = { ...session, stage: "ready" as const, manifest: {
    ...asset, version: 1 as const, resourceType: "image" as const,
  } };
  expect(await finishUpload("a7dfd32b-8744-46f5-87db-a973536a2341", ready, [])).toBe(ready);
  expect(bindings.bucket.put).not.toHaveBeenCalled();
  expect(bindings.stream.upload).not.toHaveBeenCalled();
});

const photo = {
  ...session, publicId: "goodluck/general/photo", resourceType: "image" as const,
  originalKey: "originals/image/upload", filename: "photo.jpg", mimeType: "image/jpeg",
};
const storedImage = (format: string) => {
  const id = "a7dfd32b-8744-46f5-87db-a973536a2341";
  bindings.bucket.put.mockResolvedValue({ etag: "lock" });
  bindings.bucket.get.mockImplementation(async (key: string) => key === `uploads/${id}.json` ? { json: async () => photo }
    : key === photo.originalKey ? { size: 100, body: "bytes" } : null);
  bindings.images.info.mockResolvedValue({ format, fileSize: 100, width: 10, height: 8 });
  return finishUpload(id, photo, [{ partNumber: 1, etag: "etag" }]);
};

test("a PNG saved with a .jpg name is recorded as the PNG it is", async () => {
  const result = await storedImage("image/png");
  expect(result.stage === "ready" && result.manifest.mimeType).toBe("image/png");
});

test("an unsupported image is refused even when its name says JPEG", async () => {
  await expect(storedImage("image/heic")).rejects.toThrow("not supported");
});
