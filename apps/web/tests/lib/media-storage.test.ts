import { beforeEach, expect, test, vi } from "vitest";

const bindings = vi.hoisted(() => ({
  bucket: { get: vi.fn(), head: vi.fn(), put: vi.fn(), delete: vi.fn(), list: vi.fn(), createMultipartUpload: vi.fn(), resumeMultipartUpload: vi.fn() },
  images: { info: vi.fn() },
}));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: { MEDIA: bindings.bucket, IMAGES: bindings.images } }) }));

const { readManifest, getAsset, searchAssets, manifestKey, destroyAsset } = await import("@/lib/integrations/media-storage");
const { beginUpload, finishUpload, PART_SIZE, uploadPart, uploadRequest } = await import("@/lib/integrations/media-upload");
const asset = {
  version: 1, publicId: "goodluck/team/fixture", resourceType: "image", originalKey: "originals/image/fixture",
  filename: "fixture.webp", mimeType: "image/webp", width: 640, height: 480, bytes: 500,
  createdAt: "2026-11-15T00:00:00.000Z",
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

test("the library displays a cataloged video poster from its image URL", async () => {
  const video = { ...asset, resourceType: "video", stream: null, poster: "/images/hero/film-poster.webp" };
  bindings.bucket.get.mockResolvedValue({ json: async () => video });
  bindings.bucket.head.mockResolvedValue({ size: video.bytes });
  expect((await getAsset("video", video.publicId))?.posterUrl)
    .toBe("/media/image/goodluck/hero/film-poster?width=320&quality=eco&format=auto");
});

test("deleting a video removes its R2 original and catalog entry", async () => {
  const video = { ...asset, resourceType: "video", originalKey: "originals/video/fixture" };
  bindings.bucket.get.mockResolvedValue({ json: async () => video });
  await destroyAsset("video", asset.publicId);
  expect(bindings.bucket.delete).toHaveBeenCalledWith([video.originalKey, manifestKey("video", asset.publicId)]);
});

test.each([{}, { stream: null }])("plays the cataloged MP4 with only R2 and Images configured (%j)", async (legacy) => {
  const { GET } = await import("@/app/media/[...path]/route");
  const manifest = { ...asset, resourceType: "video", mimeType: "video/mp4", originalKey: "originals/video/fixture" };
  const bytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);
  const key = manifestKey("video", manifest.publicId);
  bindings.bucket.get.mockImplementation(async (name: string) => {
    if (name === key) return { json: async () => ({ ...manifest, ...legacy }) };
    if (name === manifest.originalKey) return { size: manifest.bytes, body: new Blob([bytes]).stream() };
    return null;
  });
  bindings.bucket.head.mockResolvedValue({ size: manifest.bytes });
  const path = ["video", ...manifest.publicId.split("/")];
  const response = await GET(new Request(`https://example.org/media/${path.join("/")}`, {
    headers: { range: "bytes=0-7" },
  }), { params: Promise.resolve({ path }) });
  expect(response.status).toBe(206);
  expect(response.headers.get("content-type")).toBe("video/mp4");
  expect(response.headers.get("content-range")).toBe(`bytes 0-7/${manifest.bytes}`);
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
});

test("upload input enforces supported types and the file-size boundary", () => {
  const input = { resourceType: "video", filename: "film.mp4", mimeType: "video/mp4", size: 30_000_000_000 };
  expect(uploadRequest.safeParse(input).success).toBe(true);
  expect(uploadRequest.safeParse({ ...input, size: 30_000_000_001 }).success).toBe(false);
  expect(uploadRequest.safeParse({ ...input, mimeType: "video/webm" }).success).toBe(false);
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

test.each([false, true])("publishes an R2 MP4 (replacing: %s)", async (replace) => {
  const id = "a7dfd32b-8744-46f5-87db-a973536a2341";
  const key = manifestKey("video", session.publicId);
  const previous = {
    ...asset, resourceType: "video", publicId: session.publicId, originalKey: "originals/video/previous",
    stream: null,
  };
  bindings.bucket.put.mockResolvedValue({ etag: "lock" });
  bindings.bucket.get.mockImplementation(async (name: string) => {
    if (name === `uploads/${id}.json`) return { json: async () => session };
    if (name === session.originalKey) return { size: 100, arrayBuffer: () => new Blob(["\x00\x00\x00\x10ftypisom\x00\x00\x02\x00"]).arrayBuffer() };
    return replace && name === key ? { json: async () => previous } : null;
  });
  const result = await finishUpload(id, session, [{ partNumber: 1, etag: "etag" }]);
  expect(result).toMatchObject({ stage: "ready", manifest: { originalKey: session.originalKey, mimeType: "video/mp4" } });
  expect(bindings.bucket.put).toHaveBeenCalledWith(key, expect.any(String),
    expect.objectContaining({ customMetadata: { asset: JSON.stringify(result.stage === "ready" && result.manifest) } }));
  if (replace) expect(bindings.bucket.delete).toHaveBeenCalledWith(previous.originalKey);
});

test.each(["plain text", "\x00\x00\x00\x10ftypavif\x00\x00\x00\x00"])("rejects a mislabeled MP4 before publishing a catalog", async (header) => {
  const id = "a7dfd32b-8744-46f5-87db-a973536a2341";
  bindings.bucket.put.mockResolvedValue({ etag: "lock" });
  bindings.bucket.get.mockImplementation(async (key: string) => key === `uploads/${id}.json`
    ? { json: async () => session } : { size: 100, arrayBuffer: () => new Blob([header]).arrayBuffer() });
  await expect(finishUpload(id, session, [{ partNumber: 1, etag: "etag" }])).rejects.toThrow("video format");
  expect(bindings.bucket.put.mock.calls.some(([key]) => key.startsWith("catalog/"))).toBe(false);
});

test("concurrent completion rejects the second request", async () => {
  bindings.bucket.put.mockResolvedValue(null);
  await expect(finishUpload("a7dfd32b-8744-46f5-87db-a973536a2341", session,
    [{ partNumber: 1, etag: "etag" }])).rejects.toThrow("already being processed");
});

test("retrying a ready upload returns the result without writing again", async () => {
  const ready = { ...session, stage: "ready" as const, manifest: {
    ...asset, version: 1 as const, resourceType: "image" as const,
  } };
  expect(await finishUpload("a7dfd32b-8744-46f5-87db-a973536a2341", ready, [])).toBe(ready);
  expect(bindings.bucket.put).not.toHaveBeenCalled();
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
