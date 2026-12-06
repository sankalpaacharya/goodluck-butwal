import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");
const results = [];
try {
  const [origin, manifestFile, reportFile] = process.argv.slice(2);
  if (!["http://127.0.0.1:8787", "https://goodluck.grgbimal17.workers.dev", "https://goodluck.services"].includes(origin) || !reportFile) throw new Error("Unexpected smoke-test target");
  const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
  async function check(name, path, expected, options = {}) {
    const response = await fetch(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(20000), ...options });
    const bytes = Buffer.from(await response.arrayBuffer());
    results.push({ name, status: response.status, expected, passed: response.status === expected, bytes: bytes.length });
    return { response, bytes };
  }
  const home = await check("homepage", "/", 200);
  for (const path of ["/destinations", "/services", "/courses", "/institutions", "/news", "/events", "/about/team", "/contact", "/admin/login", "/search?q=Australia"]) await check(path, path, 200);
  const admin = await check("anonymous-admin", "/admin", 307);
  results.push({ name: "admin-login-location", passed: admin.response.headers.get("location") === "/admin/login" });
  const redirect = await check("legacy-redirect", "/study-abroad", 308);
  results.push({ name: "legacy-redirect-location", passed: redirect.response.headers.get("location") === "/destinations" });
  const auth = await check("anonymous-session", "/api/auth/get-session", 200);
  results.push({ name: "anonymous-session-empty", passed: auth.bytes.toString() === "null" });
  const health = await check("database-health", "/api/health", 200);
  results.push({ name: "database-up", passed: JSON.parse(health.bytes).database === "up" });
  await check("static-logo", "/brand/logo.png", 200);
  const html = home.bytes.toString();
  const assets = [...new Set(html.match(/\/_next\/static\/[^"\s<>]+\.(?:js|css)/g) ?? [])];
  for (const extension of [".js", ".css"]) {
    const path = assets.find((asset) => asset.endsWith(extension));
    if (!path) throw new Error("Static artifact reference is absent");
    const asset = await check(`static${extension}`, path, 200);
    results.push({ name: `immutable${extension}`, passed: /immutable/.test(asset.response.headers.get("cache-control") ?? "") });
  }
  results.push({ name: "csp", passed: home.response.headers.get("content-security-policy")?.includes("https://challenges.cloudflare.com") === true });
  results.push({ name: "no-source-cdn", passed: !html.includes("https://res.cloudinary.com/") });
  const image = manifest.assets.find((asset) => asset.resourceType === "image" && asset.mimeType === "image/png");
  if (!image) throw new Error("Image fixture is absent");
  const path = `/media/image/${image.publicId.split("/").map(encodeURIComponent).join("/")}`;
  const original = await check("image-original", path, 200);
  results.push({ name: "image-original-sha256", passed: createHash("sha256").update(original.bytes).digest("hex") === image.sha256 });
  const head = await check("image-head", path, 200, { method: "HEAD" });
  results.push({ name: "image-head-metadata", passed: head.bytes.length === 0 && head.response.headers.get("etag") === original.response.headers.get("etag") && head.response.headers.get("content-type") === original.response.headers.get("content-type") });
  await check("image-not-modified", path, 304, { headers: { "if-none-match": original.response.headers.get("etag") } });
  const range = await check("image-range", path, 206, { headers: { range: "bytes=0-31" } });
  results.push({ name: "image-range-bytes", passed: range.bytes.equals(original.bytes.subarray(0, 32)) });
  const resized = await check("image-transformation", `${path}?width=320`, 200, { headers: { accept: "image/png" } });
  if (resized.response.ok) {
    const sourceMetadata = await sharp(original.bytes).metadata();
    const metadata = await sharp(resized.bytes).metadata();
    results.push({ name: "image-dimensions", passed: metadata.width === Math.min(320, image.width) && Math.abs(metadata.height / metadata.width - image.height / image.width) < 0.02 });
    results.push({ name: "image-alpha", passed: !sourceMetadata.hasAlpha || metadata.hasAlpha === true });
  }
  for (const width of [160, 240, 840]) {
    const imageResponse = await check(`existing-image-width-${width}`, `${path}?width=${width}`, 200, { headers: { accept: "image/png" } });
    if (imageResponse.response.ok) {
      const metadata = await sharp(imageResponse.bytes).metadata();
      results.push({ name: `existing-image-dimensions-${width}`, passed: metadata.width === Math.min(width, image.width) });
    }
  }
  for (const [index, video] of manifest.assets.filter((asset) => asset.resourceType === "video").entries()) {
    const path = `/media/video/${video.publicId.split("/").map(encodeURIComponent).join("/")}`;
    await check(`video-${index + 1}-original`, path, 200, { method: "HEAD" });
    const range = await check(`video-${index + 1}-range`, path, 206, { headers: { range: "bytes=0-31" } });
    results.push({ name: `video-${index + 1}-mp4`, passed: range.response.headers.get("content-type") === "video/mp4"
      && range.response.headers.get("content-range") === `bytes 0-31/${video.bytes}`
      && range.bytes.length === 32 && range.bytes.toString("ascii", 4, 8) === "ftyp" });
  }
  const report = { target: origin, checks: results.length, passed: results.filter((result) => result.passed).length, failed: results.filter((result) => !result.passed).map((result) => ({ name: result.name, status: result.status ?? null })), results };
  await writeFile(reportFile, JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ target: origin, checks: report.checks, passed: report.passed, failed: report.failed }));
  if (report.failed.length) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ smokeFailed: true, errorType: error.name, errorCode: error.code ?? null, completedChecks: results.length }));
  process.exitCode = 1;
}
