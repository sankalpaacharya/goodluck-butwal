import { beforeEach, expect, test, vi } from "vitest";

const bindings = vi.hoisted(() => ({
  get: vi.fn(), transform: vi.fn(), output: vi.fn(),
}));
vi.mock("@/lib/integrations/media-storage", () => ({
  mediaBindings: () => ({
    bucket: { get: bindings.get },
    images: { input: () => ({ transform: bindings.transform }) },
  }),
  readManifest: async () => ({ originalKey: "originals/image/fixture", mimeType: "image/png" }),
}));
vi.mock("@/lib/integrations/media-upload", () => ({ readUpload: async () => null }));
const { GET } = await import("@/app/media/[...path]/route");

beforeEach(() => {
  vi.resetAllMocks();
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
