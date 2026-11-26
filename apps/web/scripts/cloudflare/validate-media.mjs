import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const require = createRequire(import.meta.url);
const nextRequire = createRequire(require.resolve("next/package.json"));
const sharp = nextRequire("sharp");
const run = promisify(execFile);
const report = {
  assets: 0, images: 0, videos: 0, bytes: 0,
  checksumsMatched: 0, sizesMatched: 0, dimensionsMatched: 0,
  durationSeconds: 0, minimumVideoSeconds: null, maximumVideoSeconds: null,
  failures: { unreadable: 0, checksum: 0, size: 0, dimensions: 0, metadata: 0, duration: 0 },
};

async function validate(asset) {
  report.assets++;
  try {
    const info = await stat(asset.localFile);
    if (!info.isFile()) throw new Error("Not a regular file");
    report.bytes += info.size;
    if (info.size === asset.bytes) report.sizesMatched++;
    else report.failures.size++;
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(asset.localFile)) hash.update(chunk);
    if (hash.digest("hex") === asset.sha256) report.checksumsMatched++;
    else report.failures.checksum++;
  } catch {
    report.failures.unreadable++;
    return;
  }
  try {
    let width;
    let height;
    if (asset.resourceType === "image") {
      report.images++;
      const metadata = await sharp(asset.localFile).metadata();
      width = metadata.width;
      height = metadata.height;
    } else if (asset.resourceType === "video") {
      report.videos++;
      const { stdout } = await run("/opt/homebrew/bin/ffprobe", [
        "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,duration:format=duration",
        "-of", "json", asset.localFile,
      ], { timeout: 30000, maxBuffer: 1024 * 1024 });
      const metadata = JSON.parse(stdout);
      width = metadata.streams?.[0]?.width;
      height = metadata.streams?.[0]?.height;
      const duration = Number(metadata.format?.duration ?? metadata.streams?.[0]?.duration);
      if (Number.isFinite(duration) && duration > 0) {
        report.durationSeconds += duration;
        report.minimumVideoSeconds = Math.min(report.minimumVideoSeconds ?? duration, duration);
        report.maximumVideoSeconds = Math.max(report.maximumVideoSeconds ?? duration, duration);
      } else report.failures.duration++;
    } else throw new Error("Unsupported resource type");
    if (width > 0 && height > 0 && width === asset.width && height === asset.height) report.dimensionsMatched++;
    else report.failures.dimensions++;
  } catch {
    // Native decoder errors may contain private paths; report counts only.
    report.failures.metadata++;
  }
}

try {
  const path = process.argv[2];
  if (!path) throw new Error("Manifest required");
  const manifest = JSON.parse(await readFile(path, "utf8"));
  if (!Array.isArray(manifest.assets) || !manifest.assets.length) throw new Error("Assets required");
  for (const asset of manifest.assets) await validate(asset);
  report.durationSeconds = Math.round(report.durationSeconds * 1000) / 1000;
  console.log(JSON.stringify(report, null, 2));
  if (Object.values(report.failures).some((count) => count > 0)) process.exitCode = 1;
} catch {
  console.error("Media validation could not read the manifest; private details omitted.");
  process.exitCode = 1;
}
