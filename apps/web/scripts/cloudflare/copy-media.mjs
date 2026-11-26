import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, join } from "node:path";
import { originalKey, prepareMediaKeys } from "./media-copy-keys.mjs";

const ACCOUNT = "7877c8475bde5e0ffbcbac50140677d3";
const [input, directory, phase = "archive"] = process.argv.slice(2);
if (!input || !directory || !["archive", "stream"].includes(phase)) throw new Error("Manifest, private output directory and phase required");
const output = resolve(directory);
await mkdir(output, { recursive: true, mode: 0o700 });
process.env.WRANGLER_LOG_PATH = join(output, "wrangler.log");
process.env.WRANGLER_SEND_METRICS = "false";
process.env.WRANGLER_REGISTRY_PATH = join(output, "registry");
process.env.CLOUDFLARE_DEV_REGISTRY_PATH = join(output, "registry");
const save = (name, value) => writeFile(join(output, name), JSON.stringify(value, null, 2), { mode: 0o600 });
const report = { phase, accountVerified: false, inventoryChecked: false, archived: 0, readbacksVerified: 0, catalogsVerified: 0, streamSubmitted: 0, streamReady: 0, playbackManifestsVerified: 0, renditionsVerified: 0, segmentsVerified: 0, failed: false };
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const legacyOriginalKey = (asset) => `originals/${asset.resourceType}/${asset.sha256}`;
const catalogKey = (asset) => `catalog/${asset.resourceType}/${encodeURIComponent(asset.publicId)}.json`;
let platform;
try {
  const manifest = JSON.parse(await readFile(input, "utf8"));
  if (manifest.assets.length !== 192 || manifest.assets.filter((a) => a.resourceType === "video").length !== 6) throw new Error("Unexpected inventory");
  manifest.assets = prepareMediaKeys(manifest.assets);
  await writeFile(input, JSON.stringify(manifest, null, 2), { mode: 0o600 });
  const configPath = join(output, "proxy.json");
  const config = { name: "goodluck-media-copy", account_id: ACCOUNT, compatibility_date: "2026-11-15",
    r2_buckets: [{ binding: "MEDIA", bucket_name: "goodluck-media", remote: true }],
    ...(phase === "stream" ? { stream: { binding: "STREAM", remote: true } } : {}),
  };
  await save("proxy.json", config);
  if (config.account_id !== ACCOUNT || config.r2_buckets[0].bucket_name !== "goodluck-media") throw new Error("Target mismatch");
  report.accountVerified = true;
  const { getPlatformProxy } = await import("wrangler");
  platform = await getPlatformProxy({ configPath, remoteBindings: true, persist: false, envFiles: [] });
  const bucket = platform.env.MEDIA;
  const allowed = new Set(manifest.assets.flatMap((a) => [originalKey(a), legacyOriginalKey(a), catalogKey(a)]));
  const inventory = [];
  let cursor;
  do {
    const page = await bucket.list({ cursor });
    for (const object of page.objects) {
      if (!allowed.has(object.key)) throw new Error("Destination contains unrelated objects");
      inventory.push({ key: object.key, size: object.size, etag: object.etag });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  await save("initial-inventory.json", inventory);
  report.inventoryChecked = true;
  let state;
  try { state = JSON.parse(await readFile(join(output, "stream-state.json"), "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; state = {}; }
  function manifestValue(asset, stream = null) {
    return { version: 1, publicId: asset.publicId, resourceType: asset.resourceType, originalKey: originalKey(asset),
      filename: asset.filename, mimeType: asset.mimeType, width: asset.width, height: asset.height, bytes: asset.bytes,
      createdAt: asset.createdAt, stream };
  }
  async function publish(asset, stream = null, expectedEtag) {
    const value = manifestValue(asset, stream);
    const encoded = JSON.stringify(value);
    const existing = await bucket.get(catalogKey(asset));
    if (expectedEtag && existing?.etag !== expectedEtag) throw new Error("Catalog changed during copy");
    if (existing) {
      const priorText = await existing.text();
      const prior = JSON.parse(priorText);
      const verifiedSharedCopy = asset.destinationOriginalKey
        && prior.originalKey === legacyOriginalKey(asset)
        && JSON.stringify({ ...prior, originalKey: value.originalKey }) === encoded;
      if (prior.publicId !== value.publicId || (prior.originalKey !== value.originalKey && !verifiedSharedCopy)) throw new Error("Catalog conflict");
      if (priorText === encoded && existing.customMetadata.asset === encoded) { report.catalogsVerified++; return; }
    }
    const written = await bucket.put(catalogKey(asset), encoded, {
      httpMetadata: { contentType: "application/json" }, customMetadata: { asset: encoded },
      onlyIf: existing ? { etagMatches: existing.etag } : { etagDoesNotMatch: "*" },
    });
    if (!written) throw new Error("Catalog changed during copy");
    const check = await bucket.get(catalogKey(asset));
    if (!check || await check.text() !== encoded || check.customMetadata.asset !== encoded) throw new Error("Catalog readback mismatch");
    report.catalogsVerified++;
  }
  let progressWrites = Promise.resolve();
  const progress = () => {
    const snapshot = { ...report };
    progressWrites = progressWrites.then(() => save(`${phase}-progress.json`, snapshot));
    return progressWrites;
  };
  async function copyAsset(asset) {
    if (phase === "stream" && asset.resourceType !== "video") return;
    const bytes = await readFile(asset.localFile);
    if (bytes.length !== asset.bytes || digest(bytes) !== asset.sha256) throw new Error("Local integrity failure");
    let expectedCatalogEtag;
    if (phase === "archive" && asset.destinationOriginalKey) {
      const catalog = await bucket.get(catalogKey(asset));
      if (!catalog) throw new Error("Shared original catalog is missing");
      const text = await catalog.text();
      const prior = JSON.parse(text);
      const expected = JSON.stringify(manifestValue(asset));
      if (catalog.customMetadata.asset !== text
        || JSON.stringify({ ...prior, originalKey: originalKey(asset) }) !== expected
        || ![legacyOriginalKey(asset), originalKey(asset)].includes(prior.originalKey)) throw new Error("Shared original catalog conflict");
      const previous = await bucket.get(prior.originalKey);
      if (!previous || previous.size !== asset.bytes || digest(Buffer.from(await previous.arrayBuffer())) !== asset.sha256) throw new Error("Shared original integrity failure");
      expectedCatalogEtag = catalog.etag;
    }
    let stored = await bucket.get(originalKey(asset));
    if (!stored) {
      if (phase !== "archive") throw new Error("Original not archived");
      await bucket.put(originalKey(asset), bytes, { httpMetadata: { contentType: asset.mimeType }, customMetadata: { sha256: asset.sha256 } });
      report.archived++;
      stored = await bucket.get(originalKey(asset));
    }
    if (!stored || stored.size !== asset.bytes || stored.customMetadata.sha256 !== asset.sha256
      || stored.httpMetadata.contentType !== asset.mimeType
      || digest(Buffer.from(await stored.arrayBuffer())) !== asset.sha256) throw new Error("Remote integrity failure");
    report.readbacksVerified++;
    if (phase === "archive") {
      if (asset.resourceType === "image") await publish(asset, null, expectedCatalogEtag);
      await progress();
      return;
    }
    if (asset.resourceType !== "video") return;
    const key = asset.publicId;
    if (!state[key]) {
      const source = new URL(asset.sourceUrl);
      if (source.hostname !== "res.cloudinary.com" || source.protocol !== "https:" || !/\/v\d+\//.test(source.pathname)) throw new Error("Video source must be a verified versioned URL");
      // Persist immediately after acceptance so subsequent runs poll the same ingest.
      const video = await platform.env.STREAM.upload(source.toString(), { meta: { name: asset.filename, publicId: asset.publicId, sha256: asset.sha256 } });
      state[key] = { id: video.id };
      await save("stream-state.json", state);
      report.streamSubmitted++;
    }
    const video = await platform.env.STREAM.video(state[key].id).details();
    state[key].details = video;
    await save("stream-state.json", state);
    if (video.status.state === "error") throw new Error("Stream encoding failed");
    if (video.readyToStream) {
      if (video.input.width !== asset.width || video.input.height !== asset.height) throw new Error("Stream dimensions differ");
      const playback = await fetch(video.hlsPlaybackUrl, { signal: AbortSignal.timeout(30000) });
      const playlist = await playback.text();
      const variants = (playlist.match(/#EXT-X-STREAM-INF:/g) ?? []).length;
      if (!playback.ok || !playlist.startsWith("#EXTM3U") || variants === 0) throw new Error("Adaptive playback manifest unavailable");
      const lines = playlist.split(/\r?\n/).map((line) => line.trim());
      const variantIndex = lines.findIndex((line) => line.startsWith("#EXT-X-STREAM-INF:"));
      const renditionPath = lines.slice(variantIndex + 1).find((line) => line && !line.startsWith("#"));
      if (!renditionPath) throw new Error("Adaptive rendition missing");
      const renditionUrl = new URL(renditionPath, video.hlsPlaybackUrl);
      const rendition = await fetch(renditionUrl, { signal: AbortSignal.timeout(30000) });
      const renditionText = await rendition.text();
      if (!rendition.ok || !renditionText.startsWith("#EXTM3U")) throw new Error("Adaptive rendition unavailable");
      const segmentPath = renditionText.split(/\r?\n/).map((line) => line.trim()).find((line) => line && !line.startsWith("#"));
      if (!segmentPath) throw new Error("Adaptive segment missing");
      const segment = await fetch(new URL(segmentPath, renditionUrl), { headers: { Range: "bytes=0-1023" }, signal: AbortSignal.timeout(30000) });
      const reader = segment.body?.getReader();
      const sample = await reader?.read();
      await reader?.cancel();
      if (!segment.ok || !sample?.value?.byteLength) throw new Error("Adaptive segment unavailable");
      report.renditionsVerified++;
      report.segmentsVerified++;
      state[key].playback = { status: playback.status, variants, renditionStatus: rendition.status,
        segmentStatus: segment.status, sampledBytes: sample.value.byteLength };
      await save("stream-state.json", state);
      report.playbackManifestsVerified++;
      await publish(asset, { id: video.id, hls: video.hlsPlaybackUrl, poster: video.thumbnail });
      report.streamReady++;
    }
    await progress();
  }
  if (phase === "archive") {
    let index = 0;
    let stopped = false;
    const worker = async () => {
      while (!stopped && index < manifest.assets.length) {
        const asset = manifest.assets[index++];
        try { await copyAsset(asset); }
        catch (error) { stopped = true; throw error; }
      }
    };
    const results = await Promise.allSettled(Array.from({ length: 4 }, worker));
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
  } else {
    for (const asset of manifest.assets) await copyAsset(asset);
  }
} catch (error) {
  report.failed = true;
  await writeFile(join(output, `${phase}-error.txt`), String(error?.stack ?? error), { mode: 0o600 });
  report.errorType = error?.constructor?.name ?? "Unknown";
  if (Number.isInteger(error?.code)) report.errorCode = error.code;
  process.exitCode = 1;
} finally {
  try { await platform?.dispose(); } catch { report.disposeFailed = true; process.exitCode = 1; }
  await save(`${phase}-summary.json`, report);
  console.log(JSON.stringify(report));
}
