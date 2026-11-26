export type MediaRow = {
  kind: "static" | "cloudinary" | "r2" | null;
  staticPath: string | null;
  cloudinaryPublicId: string | null;
};

export const IMAGE_WIDTHS = [320, 480, 640, 800, 960, 1280] as const;
export const WIDE_IMAGE_WIDTHS = [...IMAGE_WIDTHS, 1920, 2560] as const;
export type Quality = "eco" | "good" | "auto";
export type Format = "auto" | "avif";

export function assetId(path: string) {
  const name = path.replace(/^\/images\//, "/").replace(/^\//, "")
    .replace(/\.[^./]+$/, "").replace(/\s+/g, "-");
  return `goodluck/${name}`;
}

export function deliveryUrl(type: "image" | "video", publicId: string, mode = "original") {
  const path = publicId.split("/").map(encodeURIComponent).join("/");
  return `/media/${type}/${path}?mode=${mode}`;
}

export function mediaIdentity(path: string): string | null {
  if (path.startsWith("/media/")) {
    return path.split("?")[0].split("/").slice(3).map(decodeURIComponent).join("/");
  }
  if (path.startsWith("/")) return assetId(path);
  try {
    const url = new URL(path);
    if (url.hostname !== "res.cloudinary.com") return null;
    const marker = url.pathname.indexOf("/upload/");
    if (marker < 0) return null;
    const parts = url.pathname.slice(marker + 8).split("/");
    while (parts.length > 1 && (/^v\d+$/.test(parts[0]) || /^(?:f|q|c|w|h|ar|g|e|fl|sp|vc|ac|br|fps|so|eo|du|dpr)_/.test(parts[0]))) parts.shift();
    return decodeURIComponent(parts.join("/")).replace(/\.(?:jpe?g|png|webp|avif|svg|mp4|webm|m3u8)$/i, "");
  } catch {
    return null;
  }
}

export function assetUrl(path: string, width = 960, quality: Quality = "eco", format: Format = "auto") {
  const id = mediaIdentity(path);
  if (!id) return path;
  return `${deliveryUrl("image", id)}&width=${width}&quality=${quality}&format=${format}`;
}

export function assetSrcSet(src: string, widths: readonly number[] = IMAGE_WIDTHS, quality: Quality = "eco", format: Format = "auto") {
  if (src.endsWith(".svg") || !mediaIdentity(src)) return undefined;
  return widths.map((width) => `${assetUrl(src, width, quality, format)} ${width}w`).join(", ");
}

export function mediaUrl(row: MediaRow, width = 640) {
  if (row.cloudinaryPublicId) return `${deliveryUrl("image", row.cloudinaryPublicId)}&width=${width}`;
  return row.staticPath ? assetUrl(row.staticPath, width) : "";
}

export function videoUrl(path: string) {
  const id = mediaIdentity(path);
  return id ? deliveryUrl("video", id) : path;
}

export function videoStreamUrl(path: string) {
  const id = mediaIdentity(path);
  return id ? deliveryUrl("video", id, "stream") : path;
}
