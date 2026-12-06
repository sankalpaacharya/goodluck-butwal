import { test, expect } from "vitest";
import { assetId, assetSrcSet, assetUrl, mediaIdentity, mediaUrl, videoUrl } from "@/lib/utils/media-url";

test("static paths retain their migrated catalog identities", () => {
  expect(assetId("/images/hero/sky-v2.webp")).toBe("goodluck/hero/sky-v2");
  expect(assetId("/brand/logo.png")).toBe("goodluck/brand/logo");
  expect(assetId("/images/news/Top 10.webp")).toBe("goodluck/news/Top-10");
});

test("image delivery preserves width, format and quality requests", () => {
  const url = new URL(assetUrl("/images/hero/sky.webp", 640, "good", "avif"), "https://example.invalid");
  expect(url.pathname).toBe("/media/image/goodluck/hero/sky");
  expect(Object.fromEntries(url.searchParams)).toEqual({ mode: "original", width: "640", quality: "good", format: "avif" });
});

test("legacy and new media rows resolve through the same R2 delivery route", () => {
  for (const kind of ["cloudinary", "r2"] as const) {
    expect(mediaUrl({ kind, staticPath: null, cloudinaryPublicId: "goodluck/team/olivia" }, 640))
      .toBe("/media/image/goodluck/team/olivia?mode=original&width=640");
  }
});

test("legacy transformed URLs preserve their original identity", () => {
  expect(mediaIdentity("https://res.cloudinary.com/goodluck/image/upload/f_auto,q_auto,w_640/v123/goodluck/team/olivia.webp"))
    .toBe("goodluck/team/olivia");
  expect(assetUrl("https://res.cloudinary.com/goodluck/image/upload/w_640/goodluck/team/olivia", 320))
    .toContain("/media/image/goodluck/team/olivia?");
});

test("responsive sources work for static paths and delivered media URLs", () => {
  const path = "/images/team/olivia.webp";
  expect(assetSrcSet(path, [320, 640])).toBe(`${assetUrl(path, 320)} 320w, ${assetUrl(path, 640)} 640w`);
  expect(assetSrcSet(mediaUrl({ kind: "r2", staticPath: null, cloudinaryPublicId: "goodluck/team/olivia" })))
    .toContain("width=1280");
  expect(assetSrcSet("/images/flags/australia.svg")).toBeUndefined();
});

test("unrelated external URLs and inline images are unchanged", () => {
  for (const value of ["data:image/gif;base64,R0lGOD", "", "https://example.invalid/photo.jpg"]) {
    expect(assetUrl(value)).toBe(value);
    expect(assetSrcSet(value)).toBeUndefined();
  }
});

test("public video playback uses the original archive", () => {
  expect(videoUrl("/videos/visa.mp4")).toBe("/media/video/goodluck/videos/visa?mode=original");
});

test("public video playback requires a catalog identity", () => {
  expect(videoUrl("https://example.invalid/film.mp4")).toBeUndefined();
});
