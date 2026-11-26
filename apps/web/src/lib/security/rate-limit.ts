import { and, count, eq, gte } from "drizzle-orm";
import type { AnySQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import { db } from "@/lib/database";

const MAX_PER_HOUR = 3;

// Counted from the rows themselves, so there is no store to keep in sync across a restart.
export async function overRateLimit(
  table: SQLiteTable & { ipHash: AnySQLiteColumn; createdAt: AnySQLiteColumn },
  ipHash: string,
) {
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const [row] = await db
    .select({ n: count() })
    .from(table)
    .where(and(eq(table.ipHash, ipHash), gte(table.createdAt, hourAgo)));

  return row.n >= MAX_PER_HOUR;
}
