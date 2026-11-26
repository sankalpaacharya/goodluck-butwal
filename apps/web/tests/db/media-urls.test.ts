import { setupD1Fixture } from "./fixture";
import { test, expect } from "vitest";
import { mediaUrl } from "@/lib/utils/media-url";
import { listArticles } from "@/features/posts/queries";
import { listPartnerLogos } from "@/features/partners/queries";
import { listTeam } from "@/features/team/queries";

setupD1Fixture();

test("mediaUrl preserves legacy and R2 identities through the local delivery route", () => {
  const onCloudinary = { kind: "cloudinary" as const, staticPath: null, cloudinaryPublicId: "goodluck/team/olivia-graces" };
  const inPublic = { kind: "static" as const, staticPath: "/images/team/olivia-graces.webp", cloudinaryPublicId: null };

  expect(mediaUrl(onCloudinary, 640)).toBe("/media/image/goodluck/team/olivia-graces?mode=original&width=640");
  expect(mediaUrl({ ...onCloudinary, kind: "r2" }, 640)).toBe(mediaUrl(onCloudinary, 640));
  expect(mediaUrl(inPublic, 640)).toBe("/media/image/goodluck/team/olivia-graces?mode=original&width=640&quality=eco&format=auto");
});

test("CMS queries return same-origin media delivery URLs", async () => {
  const [articles, team, logos] = await Promise.all([listArticles(), listTeam(), listPartnerLogos()]);

  const urls = [...articles.map((a) => a.image), ...team.map((m) => m.photo), ...logos].filter(Boolean);

  expect(urls.length).toBeGreaterThan(0);
  expect(urls.every((url) => url.startsWith("/media/image/"))).toBe(true);
});
