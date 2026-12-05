import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import migratedVideos from "../../scripts/cloudflare/archived-video-manifests.json";

const bindings = vi.hoisted(() => ({
  get: vi.fn(), head: vi.fn(), readManifest: vi.fn(), transform: vi.fn(), output: vi.fn(),
}));
vi.mock("@/lib/integrations/media-storage", () => ({
  mediaBindings: () => ({
    bucket: { get: bindings.get, head: bindings.head },
    images: { input: () => ({ transform: bindings.transform }) },
  }),
  readManifest: bindings.readManifest,
}));
vi.mock("@/lib/integrations/media-upload", () => ({ readUpload: async () => null }));
const { GET } = await import("@/app/media/[...path]/route");

beforeEach(() => {
  vi.resetAllMocks();
  bindings.readManifest.mockResolvedValue({ originalKey: "originals/image/fixture", mimeType: "image/png" });
  bindings.get.mockResolvedValue({ body: new ReadableStream() });
  bindings.transform.mockReturnValue({ output: bindings.output });
  bindings.output.mockResolvedValue({ response: () => new Response("image", { headers: { "content-type": "image/png" } }) });
});

test.each([40, 48, 64, 80, 96, 112, 120, 160, 240, 320, 480, 640, 800, 840, 960, 1280, 1920, 2560])(
  "existing image delivery width %i reaches the Images binding",
  async (width) => {
    const response = await GET(new Request(`https://example.invalid/media/image/fixture?width=${width}`), {
      params: Promise.resolve({ path: ["image", "fixture"] }),
    });
    expect(response.status).toBe(200);
    expect(bindings.transform).toHaveBeenCalledWith({ width, fit: "scale-down" });
    expect(response.headers.get("content-type")).toBe("image/png");
  },
);

test("unsupported widths are rejected before reading an original or transforming it", async () => {
  const response = await GET(new Request("https://example.invalid/media/image/fixture?width=321"), {
    params: Promise.resolve({ path: ["image", "fixture"] }),
  });
  expect(response.status).toBe(400);
  expect(bindings.get).not.toHaveBeenCalled();
  expect(bindings.transform).not.toHaveBeenCalled();
});

function requestVideo(name: string, query = "") {
  return GET(new Request(`https://example.invalid/media/video/goodluck/videos/${name}${query}`, {
    headers: { Range: "bytes=1-2" },
  }), { params: Promise.resolve({ path: ["video", "goodluck", "videos", name] }) });
}

test.each(migratedVideos)("serves the original and poster for $publicId from its catalog", async (asset) => {
  const name = asset.filename.replace(/\.mp4$/, "");
  const bytes = await readFile(new URL(`../../public/videos/${asset.filename}`, import.meta.url));
  const key = `originals/video/${createHash("sha256").update(bytes).digest("hex")}`;
  bindings.readManifest.mockResolvedValue(asset);
  bindings.head.mockResolvedValue({ size: bytes.length });
  bindings.get.mockResolvedValue({ size: bytes.length, body: new Blob([bytes.subarray(1, 3)]).stream() });

  const response = await requestVideo(name);

  expect(bindings.readManifest).toHaveBeenCalledWith("video", asset.publicId);
  expect(response.status).toBe(206);
  expect(bindings.get).toHaveBeenCalledWith(key, { range: { offset: 1, length: 2 } });
  expect(response.headers.get("content-range")).toBe(`bytes 1-2/${bytes.length}`);
  expect(response.headers.get("content-type")).toBe("video/mp4");
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes.subarray(1, 3));

  const poster = await requestVideo(name, "?mode=poster");
  const expected = name.startsWith("goodluck-education") ? "hero/film-poster" : `services/${name}-poster`;
  expect(poster.status).toBe(302);
  expect(new URL(poster.headers.get("location")!).pathname).toBe(`/media/image/goodluck/${expected}`);
});

test.each(migratedVideos)("requires a catalog entry even for $filename", async ({ filename }) => {
  const name = filename.replace(/\.mp4$/, "");
  bindings.readManifest.mockResolvedValue(null);
  expect((await requestVideo(name)).status).toBe(404);
  expect((await requestVideo(name, "?mode=poster")).status).toBe(404);
  expect(bindings.head).not.toHaveBeenCalled();
  expect(bindings.get).not.toHaveBeenCalled();
});

test("an unknown video cannot select an R2 original", async () => {
  bindings.readManifest.mockResolvedValue(null);
  expect((await requestVideo("originals/video/private")).status).toBe(404);
  expect(bindings.head).not.toHaveBeenCalled();
  expect(bindings.get).not.toHaveBeenCalled();
});

test("a video manifest cannot serve an object outside originals/video", async () => {
  bindings.readManifest.mockResolvedValue({ originalKey: "originals/image/private", mimeType: "video/mp4" });
  expect((await requestVideo("visa-guidance")).status).toBe(404);
  expect(bindings.head).not.toHaveBeenCalled();
});

test("a cataloged R2 video serves ranges to older stream URLs", async () => {
  bindings.readManifest.mockResolvedValue({ originalKey: "originals/video/new", mimeType: "video/webm", stream: null });
  bindings.head.mockResolvedValue({ size: 5 });
  bindings.get.mockResolvedValue({ size: 5, body: new Blob(["ab"]).stream() });
  const response = await requestVideo("new", "?mode=stream");
  expect(response.status).toBe(206);
  expect(response.headers.get("content-type")).toBe("video/webm");
  expect(await response.text()).toBe("ab");
});

test("a cataloged video delivers its declared image poster without Stream", async () => {
  bindings.readManifest.mockResolvedValue({
    originalKey: "originals/video/new", mimeType: "video/mp4", stream: null, poster: "/images/hero/film-poster.webp",
  });
  const response = await requestVideo("new", "?mode=poster");
  expect(response.status).toBe(302);
  expect(new URL(response.headers.get("location")!).pathname).toBe("/media/image/goodluck/hero/film-poster");
});

test("a video with no poster reports a missing image", async () => {
  bindings.readManifest.mockResolvedValue({ originalKey: "originals/video/new", mimeType: "video/mp4", stream: null });
  expect((await requestVideo("new", "?mode=poster")).status).toBe(404);
});
