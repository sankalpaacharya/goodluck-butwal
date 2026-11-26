import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve, relative, extname } from "node:path";

const [snapshotFile, manifestFile, publicDirectory, reportFile] = process.argv.slice(2);
if (!reportFile) throw new Error("Snapshot, media manifest, public directory and private report paths are required");
const snapshot = JSON.parse(await readFile(snapshotFile, "utf8"));
const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
const known = new Set(manifest.assets.map((asset) => `${asset.resourceType}/${asset.publicId}`));
const assetId = (path) => `goodluck/${path.replace(/^\/images\//, "/").replace(/^\//, "").replace(/\.[^./]+$/, "").replace(/\s+/g, "-")}`;
const missing = [];
let databaseReferences = 0;
for (const row of snapshot.tables.media_assets.rows) {
  const id = row.cloudinary_public_id ?? (row.static_path ? assetId(row.static_path) : null);
  if (!id) continue;
  databaseReferences++;
  if (!known.has(`${row.type}/${id}`)) missing.push({ source: "database", id, type: row.type });
}
let publicFiles = 0;
const publicRoot = resolve(publicDirectory);
async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = resolve(directory, entry.name);
    if (entry.isDirectory()) { await walk(file); continue; }
    const extension = extname(entry.name).toLowerCase();
    if (![".jpg", ".jpeg", ".png", ".webp", ".avif", ".svg", ".mp4", ".webm"].includes(extension)) continue;
    const path = `/${relative(publicRoot, file).split("\\").join("/")}`;
    const type = [".mp4", ".webm"].includes(extension) ? "video" : "image";
    publicFiles++;
    if (!known.has(`${type}/${assetId(path)}`)) missing.push({ source: "public", path, id: assetId(path), type });
  }
}
await walk(publicRoot);
await writeFile(reportFile, JSON.stringify({ databaseReferences, publicFiles, embeddedReferences: manifest.references.length, missing }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ databaseReferences, publicFiles, embeddedReferences: manifest.references.length, unresolvedReferences: missing.length }));
if (missing.length) process.exitCode = 1;
