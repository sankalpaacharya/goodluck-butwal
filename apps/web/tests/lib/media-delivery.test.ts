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

function requestVideo(name: string) {
  return GET(new Request(`https://example.invalid/media/video/goodluck/videos/${name}`, {
    headers: { Range: "bytes=1-2" },
  }), { params: Promise.resolve({ path: ["video", "goodluck", "videos", name] }) });
}

test.each(migratedVideos)("serves the original for $publicId from its catalog", async (asset) => {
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
});

test.each(migratedVideos)("requires a catalog entry even for $filename", async ({ filename }) => {
  const name = filename.replace(/\.mp4$/, "");
  bindings.readManifest.mockResolvedValue(null);
  expect((await requestVideo(name)).status).toBe(404);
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
