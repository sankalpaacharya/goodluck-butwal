import { mediaBindings, readManifest } from "@/lib/integrations/media-storage";
import { byteRange, imageFormat, responseBody } from "@/lib/integrations/media-response";
import { readUpload } from "@/lib/integrations/media-upload";
import { archivedVideos } from "@/lib/integrations/archived-videos";
import { assetUrl, WIDE_IMAGE_WIDTHS } from "@/lib/utils/media-url";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const [type, ...parts] = path;
  const { bucket, images } = mediaBindings();
  let originalKey: string;
  let mimeType: string;
  if (type === "source" && parts.length === 1) {
    const session = await readUpload(parts[0]);
    if (!session) return new Response(null, { status: 404 });
    originalKey = session.originalKey;
    mimeType = session.mimeType;
  } else {
    if ((type !== "image" && type !== "video") || parts.length === 0 || parts.some((part) => !part || part === "." || part === "..")) {
      return new Response(null, { status: 404 });
    }
    const publicId = parts.join("/");
    const manifest = await readManifest(type, publicId);
    const archived = type === "video" && !manifest ? archivedVideos.get(publicId) : undefined;
    const asset = manifest ?? archived;
    if (!asset || (type === "video" && !asset.originalKey.startsWith("originals/video/"))) {
      return new Response(null, { status: 404 });
    }
    const url = new URL(request.url);
    const mode = url.searchParams.get("mode") ?? "original";
    if (archived && mode === "poster") {
      return Response.redirect(new URL(assetUrl(archived.poster, 320), url), 302);
    }
    if (manifest && type === "video" && (mode === "stream" || mode === "poster")) {
      if (!manifest.stream) return new Response("This video is still processing.", { status: 503, headers: { "retry-after": "5" } });
      const target = new URL(mode === "stream" ? manifest.stream.hls : manifest.stream.poster);
      if (mode === "poster") target.searchParams.set("width", "320");
      return Response.redirect(target.toString(), 302);
    }
    originalKey = asset.originalKey;
    mimeType = manifest?.mimeType ?? "video/mp4";
    const width = Number(url.searchParams.get("width"));
    if (type === "image" && width && mimeType !== "image/svg+xml") {
      if (![40, 48, 64, 80, 96, 112, 120, 160, 240, 840, ...WIDE_IMAGE_WIDTHS].some((allowed) => allowed === width)) return new Response(null, { status: 400 });
      const original = await bucket.get(originalKey);
      if (!original) return new Response(null, { status: 404 });
      const accept = request.headers.get("accept") ?? "";
      const format = imageFormat(accept, url.searchParams.get("format"), mimeType);
      const quality = url.searchParams.get("quality") === "good" ? 85 : url.searchParams.get("quality") === "auto" ? 75 : 60;
      const result = await images.input(original.body).transform({ width, fit: "scale-down" }).output({ format, quality });
      const response = result.response();
      response.headers.set("cache-control", "public, max-age=3600, must-revalidate");
      response.headers.set("vary", "Accept");
      response.headers.set("x-content-type-options", "nosniff");
      return response;
    }
  }
  let range: { offset: number; length: number } | undefined;
  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    const metadata = await bucket.head(originalKey);
    if (!metadata) return new Response(null, { status: 404 });
    const ifRange = request.headers.get("if-range");
    if (!ifRange || ifRange === metadata.httpEtag) {
      const parsed = byteRange(rangeHeader, metadata.size);
      if (!parsed) return new Response(null, { status: 416, headers: { "content-range": `bytes */${metadata.size}` } });
      range = parsed;
    }
  }
  const object = await bucket.get(originalKey, range ? { range } : undefined);
  if (!object) return new Response(null, { status: 404 });
  const headers = new Headers({
    "content-type": mimeType, "etag": object.httpEtag, "accept-ranges": "bytes",
    "cache-control": type === "source" ? "private, no-store" : "public, max-age=3600, must-revalidate",
    "x-content-type-options": "nosniff",
  });
  if (request.headers.get("if-none-match") === object.httpEtag && !request.headers.has("range")) return new Response(null, { status: 304, headers });
  if (range) {
    headers.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
    headers.set("content-length", String(range.length));
    return new Response(responseBody(object.body), { status: 206, headers });
  }
  headers.set("content-length", String(object.size));
  return new Response(responseBody(object.body), { headers });
}
