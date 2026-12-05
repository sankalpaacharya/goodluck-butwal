import { beforeEach, expect, test, vi } from "vitest";

const bucket = vi.hoisted(() => ({ createMultipartUpload: vi.fn(), put: vi.fn() }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: { MEDIA: bucket, STREAM: {}, IMAGES: {} } }) }));
vi.mock("@/lib/auth/session", () => ({
  requireActor: async () => ({ id: "actor-id", role: "admin", officeId: null, isActive: true }),
}));
vi.mock("@/features/media/queries", () => ({ assetByPublicId: vi.fn() }));

const { POST } = await import("@/app/api/admin/media/sign/route");

const png = { resourceType: "image", filename: "IMG_8195.PNG", mimeType: "image/png", size: 365 * 1024 };
const sign = (body: object) =>
  POST(new Request("http://localhost/api/admin/media/sign", {
    method: "POST", headers: { origin: "http://localhost", "content-type": "application/json" }, body: JSON.stringify(body),
  }));

beforeEach(() => {
  vi.resetAllMocks();
  bucket.createMultipartUpload.mockResolvedValue({ uploadId: "multipart-id" });
});

test("malformed JSON is rejected before an upload is created", async () => {
  const res = await POST(new Request("http://localhost/api/admin/media/sign", {
    method: "POST",
    headers: { origin: "http://localhost", "content-type": "application/json" },
    body: "{",
  }));
  expect(res.status).toBe(400);
  expect((await res.json()).ok).toBe(false);
  expect(bucket.createMultipartUpload).not.toHaveBeenCalled();
});

test("a folder with capitals and spaces is refused as a folder problem, not a file problem", async () => {
  const res = await sign({ ...png, folder: "Success Stories" });
  expect(res.status).toBe(400);
  expect((await res.json()).error).toBe("That folder name is not allowed. Use lower case letters, numbers and hyphens.");
  expect(bucket.createMultipartUpload).not.toHaveBeenCalled();
});

test("the same PNG is accepted with a valid folder", async () => {
  const res = await sign({ ...png, folder: "success-stories" });
  expect(res.status).toBe(200);
  expect((await res.json()).ok).toBe(true);
  expect(bucket.createMultipartUpload).toHaveBeenCalledOnce();
});

test("an unknown file type is refused as a file type problem", async () => {
  const res = await sign({ ...png, mimeType: "", folder: "general" });
  expect(res.status).toBe(400);
  expect((await res.json()).error).toMatch(/Choose a JPEG, PNG, WebP or AVIF image/);
});

test("a file over 30 GB is refused as a size problem", async () => {
  const res = await sign({ resourceType: "video", filename: "film.mp4", mimeType: "video/mp4", size: 30_000_000_001 });
  expect(res.status).toBe(400);
  expect((await res.json()).error).toMatch(/30 GB/);
});
