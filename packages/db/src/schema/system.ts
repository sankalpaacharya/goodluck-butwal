import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { columnChecks, lengthCheck, utcNow, utcTimestamp } from "./columns";
import { base, users } from "./core";

// Key-value by design: the admin edits values, so a row per setting beats a wide table.
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey().notNull(),
  value: text("value", { mode: "json" }),
  updatedBy: text("updated_by").references(() => users.id),
  updatedAt: utcTimestamp("updated_at").notNull().default(utcNow),
}, (t) => [
  ...columnChecks("settings", t),
  lengthCheck("settings_key_length", t.key, 80),
]);

export const redirects = sqliteTable(
  "redirects",
  {
    ...base,
    fromPath: text("from_path").notNull().unique(),
    toPath: text("to_path").notNull(),
    statusCode: integer("status_code").notNull().default(301),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    note: text("note"),
  },
  (t) => [
    ...columnChecks("redirects", t),uniqueIndex("redirects_from_path_idx").on(t.fromPath)],
);
