import { createHash } from "node:crypto";
import { readFile, writeFile, stat } from "node:fs/promises";
import { resolve, basename } from "node:path";

const [coverageFile, manifestFile, publicDirectory, objectsDirectory] = process.argv.slice(2);
if (!objectsDirectory) throw new Error("Coverage, manifest, public directory and private objects directory are required");
const coverage = JSON.parse(await readFile(coverageFile, "utf8"));
const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
const root = resolve(publicDirectory);
let added = 0;
for (const missing of coverage.missing.filter((entry) => entry.source === "public")) {
  if (manifest.assets.some((asset) => asset.publicId === missing.id && asset.resourceType === missing.type)) continue;
  const path = resolve(root, `.${missing.path}`);
  if (!path.startsWith(`${root}/`)) throw new Error("Public media path escaped the repository directory");
  const bytes = await readFile(path);
  if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("Local supplementary asset needs a verified image decoder");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const file = resolve(objectsDirectory, sha256);
  await writeFile(file, bytes, { mode: 0o600 });
  manifest.assets.push({ publicId: missing.id, resourceType: missing.type, format: "png", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bytes: bytes.length, sha256, filename: basename(path), createdAt: (await stat(path)).mtime.toISOString(), mimeType: "image/png", sourcePath: path, localFile: file });
  added++;
}
await writeFile(manifestFile, JSON.stringify(manifest), { mode: 0o600 });
console.log(JSON.stringify({ repositoryOriginalsCopied: added, totalOriginals: manifest.assets.length }));
