import { setupD1Fixture } from "./fixture";
import { expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { mediaAssets, users } from "@goodluck/db/schema";
import { db } from "@/lib/database";
import { recordUpload } from "@/features/media/actions";

vi.mock("@/lib/auth/session", () => ({
  requireActor: async () => ({ id: "fixture-uploader", role: "admin", officeId: null, isActive: true }),
}));
vi.mock("@/lib/integrations/media-storage", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/integrations/media-storage")>(),
  getAsset: async () => ({ filename: "film.mp4", format: "mp4", bytes: 3_000_000_000, width: 1920, height: 1080 }),
}));

setupD1Fixture();

test("an R2 video larger than the D1 size column can still be recorded", async () => {
  await db.insert(users).values({ id: "fixture-uploader", name: "Uploader", email: "upload@example.invalid" });
  const publicId = "goodluck/general/large-film";
  expect(await recordUpload({ publicId, resourceType: "video" })).toEqual({ ok: true });
  const [row] = await db.select().from(mediaAssets).where(eq(mediaAssets.cloudinaryPublicId, publicId));
  expect(row).toMatchObject({ type: "video", kind: "r2", sizeBytes: null, width: 1920, height: 1080 });
});
