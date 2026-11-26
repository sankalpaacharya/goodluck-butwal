import { setupD1Fixture } from "./fixture";
import { test, expect } from "vitest";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/lib/database";
import { courses, institutions } from "@goodluck/db/schema";
import { listCourseFilterOptions, listCourses } from "@/features/courses/queries";
import { PER_PAGE } from "@/features/courses/filters";

setupD1Fixture();

const sorted = (values: string[]) => [...values].sort((a, b) => a.localeCompare(b));

test("the three filter lists come back separated and in order", async () => {
  const options = await listCourseFilterOptions();

  const slugs = [...options.destinations, ...options.categories, ...options.institutions].map((o) => o.slug);
  expect(new Set(slugs).size).toBe(slugs.length);

  const names = options.institutions.map((i) => i.name);
  expect(names).toEqual(sorted(names));
});

test("the window count matches a plain count of the same rows", async () => {
  const { rows, total } = await listCourses({ page: 1 });
  const [plain] = await db
    .select({ value: count() })
    .from(courses)
    .innerJoin(institutions, eq(courses.institutionId, institutions.id))
    .where(and(eq(courses.status, "published"), eq(institutions.status, "published")));

  expect(total).toBe(plain.value);
  expect(rows.length).toBeLessThanOrEqual(PER_PAGE);
});

test("a page past the end returns nothing rather than throwing", async () => {
  const { rows } = await listCourses({ page: 9999 });
  expect(rows).toEqual([]);
});
