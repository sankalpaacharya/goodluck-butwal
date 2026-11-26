import { test, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { getTableColumns, is } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import * as schema from "@goodluck/db/schema";

vi.mock("@/lib/database", () => ({ db: {} }));
const { folderOf } = await import("@/features/media/queries");
const queries = readFileSync("src/features/media/queries.ts", "utf8");

test("every media reference remains covered by the deletion guard", () => {
  const columns: string[] = [];
  for (const table of Object.values(schema)) {
    if (!is(table, SQLiteTable)) continue;
    for (const key of getTableConfig(table).foreignKeys) {
      const reference = key.reference();
      if (reference.foreignTable !== schema.mediaAssets) continue;
      for (const column of reference.columns) {
        const entry = Object.entries(getTableColumns(table)).find(([, value]) => value === column);
        if (!entry) throw new Error(`Missing property for ${column.name}`);
        columns.push(entry[0]);
      }
    }
  }
  expect(columns.length).toBeGreaterThan(5);
  for (const column of columns) expect(queries, `${column} has no deletion guard`).toContain(`.${column},`);
});

test("folder names retain their existing catalog identity", () => {
  expect(folderOf("goodluck/team/jane")).toBe("team");
  expect(folderOf("goodluck/news/visa-changes")).toBe("news");
  expect(folderOf("loose-file")).toBe("general");
});
