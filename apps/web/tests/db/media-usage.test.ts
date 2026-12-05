import { setupD1Fixture } from "./fixture";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { posts, teamMembers, testPrepCourses } from "@goodluck/db/schema";
import { findInRichText } from "@/features/media/queries";
import { db } from "@/lib/database";

setupD1Fixture();

test("finds embedded upload IDs longer than D1's LIKE pattern limit", async () => {
  const id = "goodluck/general/6eb2de71-a8ab-4b95-bb72-4f4777df4e67";
  await db.update(posts).set({ bodyHtml: `<img src="/media/image/${id}">` })
    .where(eq(posts.slug, "australia-application-guide"));

  expect(await findInRichText(id)).toBe(1);
  expect(await findInRichText(`${id}-unused`)).toBe(0);
});

test("protects images embedded in biographies and test preparation descriptions", async () => {
  const id = "goodluck/shared/study";
  const html = `<img src="/media/image/${id}">`;
  await db.update(teamMembers).set({ bioHtml: html }).where(eq(teamMembers.slug, "fixture-adviser"));
  await db.insert(testPrepCourses).values({
    name: "Fixture IELTS", slug: "fixture-ielts", testType: "ielts", descriptionHtml: html,
  });

  expect(await findInRichText(id)).toBe(2);
});
