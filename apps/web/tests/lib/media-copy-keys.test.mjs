import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { originalKey, prepareMediaKeys } from "../../scripts/cloudflare/media-copy-keys.mjs";

const scope = vi.hoisted(() => ({ bucket: undefined }));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => ({ env: { MEDIA: scope.bucket, STREAM: {}, IMAGES: {} } }),
}));
const { assetManifest, destroyAsset, getAsset, manifestKey, writeManifest } = await import("@/lib/integrations/media-storage");

const digest = (value) => createHash("sha256").update(value).digest("hex");
const sharedBytes = Buffer.from("Disposable fixture bytes shared by two distinct images");
const asset = (publicId, sha256 = digest(sharedBytes), resourceType = "image") => ({
  publicId, sha256, resourceType, filename: "fixture.webp", mimeType: "image/webp",
  width: 640, height: 480, bytes: sharedBytes.length, createdAt: "2026-11-15T00:00:00.000Z",
});

test("only the shared pair gets distinct keys while 190 original keys stay unchanged", () => {
  const assets = [asset("fixture/shared-first"), asset("fixture/shared-second"),
    ...Array.from({ length: 190 }, (_, index) => asset(`fixture/unique-${index}`, digest(`unique-${index}`))),
  ];
  const prepared = prepareMediaKeys(assets);
  expect(new Set(prepared.map(originalKey)).size).toBe(192);
  expect(prepared.filter((item) => Object.hasOwn(item, "destinationOriginalKey"))).toHaveLength(2);
  expect(prepared.slice(2).map(originalKey)).toEqual(assets.slice(2).map((item) => `originals/image/${item.sha256}`));
  expect(originalKey(prepared[0])).toBe(`originals/image/${digest(sharedBytes)}-${digest(assets[0].publicId)}`);
  expect(assets.every((item) => !Object.hasOwn(item, "destinationOriginalKey"))).toBe(true);
});

test("prepared keys are stable on reruns and inventory reordering", () => {
  const prepared = prepareMediaKeys([asset("fixture/first"), asset("fixture/second")]);
  expect(prepareMediaKeys(prepared)).toEqual(prepared);
  expect(prepareMediaKeys([...prepared].reverse())).toEqual([...prepared].reverse());
});

test("identical digests across image and video retain their separate legacy keys", () => {
  const assets = [asset("fixture/first"), asset("fixture/first", digest(sharedBytes), "video")];
  expect(prepareMediaKeys(assets)).toEqual(assets);
  expect(new Set(assets.map(originalKey)).size).toBe(2);
});

test("conflicting pins, unexpected unshared pins and duplicate identities are refused", () => {
  const first = asset("fixture/first");
  const second = asset("fixture/second");
  expect(() => prepareMediaKeys([{ ...first, destinationOriginalKey: "originals/image/unrelated" }, second])).toThrow("Unexpected destination");
  const [pinned] = prepareMediaKeys([first, second]);
  expect(() => prepareMediaKeys([pinned])).toThrow("unshared original");
  expect(() => prepareMediaKeys([first, { ...first, sha256: digest("different bytes") }])).toThrow("Duplicate media asset identity");
  expect(() => originalKey({ ...first, destinationOriginalKey: "outside/originals" })).toThrow("Unexpected destination");
  expect(() => prepareMediaKeys([{ ...first, sha256: "../unexpected" }])).toThrow("Invalid media asset");
});

let directory;
let dispose;
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "goodluck-media-key-test-"));
  vi.stubEnv("WRANGLER_LOG_PATH", join(directory, "wrangler.log"));
  vi.stubEnv("WRANGLER_REGISTRY_PATH", join(directory, "registry"));
  vi.stubEnv("CLOUDFLARE_DEV_REGISTRY_PATH", join(directory, "registry"));
  const configPath = join(directory, "wrangler.jsonc");
  await writeFile(configPath, JSON.stringify({
    name: "goodluck-media-key-test", compatibility_date: "2026-11-15",
    r2_buckets: [{ binding: "MEDIA", bucket_name: "disposable-media", remote: false }],
  }));
  const { getPlatformProxy } = await import("wrangler");
  const platform = await getPlatformProxy({ configPath, envFiles: [], persist: false, remoteBindings: false });
  scope.bucket = platform.env.MEDIA;
  dispose = platform.dispose;
}, 30_000);

afterAll(async () => {
  await dispose?.();
  if (directory) await rm(directory, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

test("real destroyAsset deletes one image while the other original and catalogue bytes survive", async () => {
  const [first, second] = prepareMediaKeys([asset("fixture/delete-first"), asset("fixture/keep-second")]);
  for (const item of [first, second]) {
    await scope.bucket.put(originalKey(item), sharedBytes);
    await writeManifest(assetManifest.parse({ ...item, version: 1, originalKey: originalKey(item), stream: null }));
  }
  const catalogBefore = await (await scope.bucket.get(manifestKey("image", second.publicId))).text();
  expect(await destroyAsset("image", first.publicId)).toBe(true);
  expect(await scope.bucket.get(originalKey(first))).toBeNull();
  expect(await scope.bucket.get(manifestKey("image", first.publicId))).toBeNull();
  const originalAfter = await scope.bucket.get(originalKey(second));
  expect(originalAfter).not.toBeNull();
  expect(Buffer.from(await originalAfter.arrayBuffer())).toEqual(sharedBytes);
  const catalogAfter = await scope.bucket.get(manifestKey("image", second.publicId));
  expect(catalogAfter).not.toBeNull();
  expect(await catalogAfter.text()).toBe(catalogBefore);
  expect(catalogAfter.customMetadata.asset).toBe(catalogBefore);
  expect(await getAsset("image", second.publicId)).toMatchObject({ publicId: second.publicId, bytes: sharedBytes.length });
});
