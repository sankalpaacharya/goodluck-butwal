import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";

const [mode, ...extra] = process.argv.slice(2);
if (!["--local", "--remote"].includes(mode) || extra.length) throw new Error("Choose --local or --remote.");
const manifests = JSON.parse(await readFile(new URL("./archived-video-manifests.json", import.meta.url), "utf8"));
const directory = await mkdtemp(join(tmpdir(), "goodluck-video-catalog-"));
const configPath = join(directory, "wrangler.json");
let platform;
try {
  await writeFile(configPath, JSON.stringify({
    name: "goodluck-video-catalog", account_id: "7877c8475bde5e0ffbcbac50140677d3", compatibility_date: "2026-11-15",
    r2_buckets: [{ binding: "MEDIA", bucket_name: "goodluck-media", remote: mode === "--remote" }],
  }));
  platform = await getPlatformProxy({
    configPath, envFiles: [], remoteBindings: mode === "--remote",
    persist: { path: fileURLToPath(new URL("../../.wrangler/state/v3", import.meta.url)) },
  });
  const bucket = platform.env.MEDIA;
  const pending = [];
  for (const manifest of manifests) {
    const key = `catalog/video/${encodeURIComponent(manifest.publicId)}.json`;
    const archivedBody = JSON.stringify(manifest);
    delete manifest.stream;
    const body = JSON.stringify(manifest);
    const object = await bucket.get(manifest.originalKey);
    if (!object || object.size !== manifest.bytes) throw new Error(`Original missing or wrong size for ${key}`);
    const sha = createHash("sha256").update(Buffer.from(await object.arrayBuffer())).digest("hex");
    if (manifest.originalKey !== `originals/video/${sha}`) throw new Error(`Original checksum mismatch for ${key}`);
    const existing = await bucket.get(key);
    if (!existing) {
      pending.push({ key, body });
      continue;
    }
    const stored = await existing.text();
    if (existing.httpMetadata.contentType !== "application/json" || existing.customMetadata.asset !== stored || (stored !== body && stored !== archivedBody)) {
      throw new Error(`Existing catalog differs at ${key}`);
    }
  }
  for (const { key, body } of pending) {
    const created = await bucket.put(key, body, {
      onlyIf: { etagDoesNotMatch: "*" }, httpMetadata: { contentType: "application/json" }, customMetadata: { asset: body },
    });
    if (!created) throw new Error(`Catalog changed before creation at ${key}`);
    const check = await bucket.get(key);
    if (!check || check.customMetadata.asset !== body || await check.text() !== body) throw new Error(`Catalog readback failed at ${key}`);
  }
  console.log(`Verified ${manifests.length} video catalogs, created ${pending.length}.`);
} finally {
  await platform?.dispose();
  await rm(directory, { recursive: true, force: true });
}
