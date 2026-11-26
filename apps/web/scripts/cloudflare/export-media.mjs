import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, chmod } from "node:fs/promises";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

const [envFile, snapshotFile, imageInventoryFile, videoInventoryFile, outputDirectory] = process.argv.slice(2);
if (!outputDirectory) throw new Error("Private env, snapshot, image inventory, video inventory and output directory are required");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
try {
  const env = parseEnv(await readFile(envFile, "utf8"));
  const cloud = env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  if (!cloud) throw new Error("Verified Goodluck cloud name is required");
  const snapshot = JSON.parse(await readFile(snapshotFile, "utf8"));
  const resources = [...JSON.parse(await readFile(imageInventoryFile, "utf8")), ...JSON.parse(await readFile(videoInventoryFile, "utf8"))];
  const identity = (url) => {
    const parsed = new URL(url);
    if (parsed.hostname !== "res.cloudinary.com" || parsed.pathname.split("/")[1] !== cloud) throw new Error("Media reference is outside verified Goodluck cloud");
    const marker = parsed.pathname.indexOf("/upload/");
    if (marker < 0) throw new Error("Unsupported source delivery type");
    const parts = parsed.pathname.slice(marker + 8).split("/");
    const transformations = [];
    while (parts.length > 1 && (/^v\d+$/.test(parts[0]) || /^[a-z]+_/.test(parts[0]))) transformations.push(parts.shift());
    return { publicId: decodeURIComponent(parts.join("/")).replace(/\.[^/.]+$/, ""), transformations, resourceType: parsed.pathname.split("/")[2] };
  };
  const references = [];
  for (const [table, data] of Object.entries(snapshot.tables)) {
    data.rows.forEach((row, index) => {
      for (const [column, value] of Object.entries(row)) {
        if (typeof value !== "string") continue;
        for (const match of value.matchAll(/https:\/\/res\.cloudinary\.com\/[^\s"'<>\\)]+/g)) {
          references.push({ table, row: index, column, url: match[0], ...identity(match[0]) });
        }
      }
    });
  }
  const identities = new Set(resources.map((resource) => `${resource.resource_type}/${resource.public_id}`));
  const missingReferences = references.filter((reference) => !identities.has(`${reference.resourceType}/${reference.publicId}`));
  if (missingReferences.length) {
    const directory = resolve(outputDirectory);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await chmod(directory, 0o700);
    await writeFile(resolve(directory, "unresolved-references.json"), JSON.stringify(missingReferences), { mode: 0o600 });
    throw new Error("Referenced source media is absent from verified scoped inventory");
  }
  const directory = resolve(outputDirectory);
  await mkdir(resolve(directory, "objects"), { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);
  await chmod(resolve(directory, "objects"), 0o700);
  const copied = [];
  for (const resource of resources) {
    const source = identity(resource.secure_url);
    if (!source.publicId.startsWith("goodluck/") || source.publicId !== resource.public_id || source.resourceType !== resource.resource_type) throw new Error("Resource identity is outside verified prefix");
    const response = await fetch(resource.secure_url, { redirect: "error" });
    if (!response.ok) throw new Error("Source media download failed");
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length !== resource.bytes) throw new Error("Source byte length differs from inventory");
    const sha256 = hash(bytes);
    const file = resolve(directory, "objects", sha256);
    try {
      const existing = await readFile(file);
      if (hash(existing) !== sha256) throw new Error("Existing private object checksum differs");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await writeFile(file, bytes, { mode: 0o600, flag: "wx" });
    }
    copied.push({ publicId: resource.public_id, resourceType: resource.resource_type, format: resource.format, width: resource.width, height: resource.height, bytes: bytes.length, sha256, filename: resource.display_name, createdAt: resource.created_at, mimeType: response.headers.get("content-type")?.split(";")[0], sourceUrl: resource.secure_url, localFile: file });
  }
  await writeFile(resolve(directory, "media-copy-manifest.json"), JSON.stringify({ format: 1, references, assets: copied }), { mode: 0o600 });
  console.log(JSON.stringify({ copiedOriginals: copied.length, images: copied.filter((asset) => asset.resourceType === "image").length, videos: copied.filter((asset) => asset.resourceType === "video").length, bytes: copied.reduce((count, asset) => count + asset.bytes, 0), embeddedReferences: references.length, unresolvedReferences: 0, sourceWrites: 0 }));
} catch (error) {
  console.error(JSON.stringify({ mediaExportFailed: true, errorType: error.name, errorCode: error.code ?? null }));
  process.exitCode = 1;
}
