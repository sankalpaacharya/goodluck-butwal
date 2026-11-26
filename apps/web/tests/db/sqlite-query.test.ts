import { setupD1Fixture } from "./fixture";
import { beforeAll, expect, test } from "vitest";
import { sql, type SQL } from "drizzle-orm";
import { integer, SQLiteSyncDialect, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { posts } from "@goodluck/db/schema";
import { db } from "@/lib/database";
import { caseInsensitiveContains, caseInsensitiveLike } from "@/lib/database/search";
import { searchTerm } from "@/features/search/query";
import { search } from "@/features/search/queries";
import { listCourses } from "@/features/courses/queries";

setupD1Fixture();

const terms = sqliteTable("query_terms", {
  id: integer("id").primaryKey(),
  value: text("value").notNull(),
});
const longTerm = "x".repeat(99) + "z";

beforeAll(async () => {
  await db.run(sql`create table query_terms (id integer primary key, value text not null)`);
  await db.insert(terms).values([
    { id: 1, value: "fee 100%" }, { id: 2, value: "fee 100x" },
    { id: 3, value: "year_one" }, { id: 4, value: "yearXone" },
    { id: 5, value: "path\\unit" }, { id: 6, value: "path/unit" },
    { id: 7, value: "École" }, { id: 8, value: "école" },
    { id: 9, value: "NURSING" },
    { id: 10, value: "Straße" }, { id: 11, value: "STRAẞE" },
    { id: 12, value: longTerm },
  ]);
  await db.insert(posts).values({
    slug: "long-query-fixture", title: longTerm, status: "published",
    publishedAt: new Date("2026-01-02T03:04:05.678Z"),
  });
});

async function ids(where: SQL) {
  return (await db.select({ id: terms.id }).from(terms).where(where).orderBy(terms.id)).map((row) => row.id);
}

test("literal contains matching treats percent, underscore and backslash as text", async () => {
  expect(await ids(caseInsensitiveContains(terms.value, "%"))).toEqual([1]);
  expect(await ids(caseInsensitiveContains(terms.value, "_"))).toEqual([3]);
  expect(await ids(caseInsensitiveContains(terms.value, "\\"))).toEqual([5]);
});

test("explicit LIKE escaping preserves literal search patterns", async () => {
  for (const [query, expected] of [["%", 1], ["_", 3], ["\\", 5]] satisfies [string, number][]) {
    const term = searchTerm(query);
    expect(term).not.toBeNull();
    if (term) expect(await ids(caseInsensitiveLike(terms.value, term.pattern))).toEqual([expected]);
  }
});

test("admin wildcard matching retains underscore semantics", async () => {
  expect(await ids(caseInsensitiveLike(terms.value, "%year_one%"))).toEqual([3, 4]);
});

test("ASCII matching is case insensitive on both query paths", async () => {
  expect(await ids(caseInsensitiveContains(terms.value, "nursing"))).toEqual([9]);
  expect(await ids(caseInsensitiveLike(terms.value, "%nursing%"))).toEqual([9]);
});

test("accented single-character case pairs match the source PostgreSQL contract", async () => {
  expect(await ids(caseInsensitiveContains(terms.value, "école"))).toEqual([7, 8]);
  expect(await ids(caseInsensitiveLike(terms.value, "%ÉCOLE%"))).toEqual([7, 8]);
});

test("sharp s matches its capital form without expanding into two letters", async () => {
  expect(await ids(caseInsensitiveLike(terms.value, "%straße%"))).toEqual([10, 11]);
  expect(await ids(caseInsensitiveLike(terms.value, "%STRASSE%"))).toEqual([]);
});

test("admin patterns longer than 50 bytes keep every character", async () => {
  expect(await ids(caseInsensitiveLike(terms.value, `%${longTerm}%`))).toEqual([12]);
  expect(await ids(caseInsensitiveLike(terms.value, `%${"x".repeat(99)}y%`))).toEqual([]);
});

test("wildcards match zero or multiple characters and underscore matches one codepoint", async () => {
  expect(await ids(caseInsensitiveLike(terms.value, "fee%100_"))).toEqual([1, 2]);
  expect(await ids(caseInsensitiveLike(terms.value, "%%%École%%%"))).toEqual([7, 8]);
  expect(await ids(caseInsensitiveLike(terms.value, "_cole"))).toEqual([7, 8]);
});

test("matching preserves SQL null and empty-string behavior", async () => {
  const [row] = await db.select({
    nullValue: caseInsensitiveLike(sql`null`, "%"),
    nullEscape: caseInsensitiveLike(sql`null`, "\\"),
    empty: caseInsensitiveLike(sql`''`, ""),
    emptyEscape: caseInsensitiveLike(sql`''`, "\\"),
    mismatchedEscape: caseInsensitiveLike(sql`'a'`, "z\\"),
    consumedEscape: caseInsensitiveLike(sql`'a'`, "a\\"),
    wildcard: caseInsensitiveLike(sql`''`, "%"),
    one: caseInsensitiveLike(sql`''`, "_"),
  }).from(terms).limit(1);
  expect(row).toEqual({ nullValue: null, nullEscape: null, empty: 1, emptyEscape: 0, mismatchedEscape: 0, consumedEscape: 0, wildcard: 1, one: 0 });
  await expect(ids(caseInsensitiveLike(terms.value, "\\"))).rejects.toThrow();
  await expect(ids(caseInsensitiveLike(sql`'ab'`, "a\\"))).rejects.toThrow();
});

test("all fourteen public search predicates fit D1 SQL and parameter limits", () => {
  const condition = sql.join(Array.from({ length: 14 }, () =>
    caseInsensitiveLike(terms.value, `%${longTerm}%`),
  ), sql` or `);
  const query = new SQLiteSyncDialect().sqlToQuery(condition);
  expect(new TextEncoder().encode(query.sql).byteLength).toBeLessThan(100_000);
  expect(query.params).toHaveLength(14);
});

test("public search matches all 100 characters and keeps its UTC date", async () => {
  const groups = await search(longTerm);
  const hits = groups.flatMap((group) => group.hits);
  expect(hits).toHaveLength(1);
  expect(hits[0].href).toBe("/news/long-query-fixture");
  expect(hits[0].article.date).toBe("2026-01-02");
  expect(await search("x".repeat(99) + "y")).toEqual([]);
});

test("course intakes round trip through JSON and match case insensitively", async () => {
  const result = await listCourses({ page: 1, intake: "March" });
  expect(result.total).toBe(1);
  expect(result.rows[0].intakes).toEqual(["march"]);
  expect(result.rows[0].fee).toContain("AUD");
  expect((await listCourses({ page: 1, intake: "April" })).rows).toEqual([]);
});

test("parallel page-data queries share the initialized local D1 binding", async () => {
  const results = await Promise.all(Array.from({ length: 12 }, () => listCourses({ page: 1 })));
  expect(results).toHaveLength(12);
  expect(results.every((result) => result.total === 1 && result.rows[0].slug === "australia-nursing")).toBe(true);
});
