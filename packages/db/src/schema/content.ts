import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { columnChecks, lengthCheck, utcNow, utcTimestamp } from "./columns";
import { base, mediaAssets, publishing, users } from "./core";
import { contentStatus } from "./enums";

export const pages = sqliteTable("pages", {
  ...base,
  ...publishing,
  slug: text("slug").notNull().unique(),
  parent: text("parent").notNull().default("about"),
  title: text("title").notNull(),
  intro: text("intro"),
  bodyHtml: text("body_html"),
  blocks: text("blocks", { mode: "json" }),
  showInNav: integer("show_in_nav", { mode: "boolean" }).notNull().default(false),
}, (t) => [
  ...columnChecks("pages", t),
  lengthCheck("pages_parent_length", t.parent, 20),
]);

// Developers add keys, the admin only ever edits values.
export const uiStrings = sqliteTable(
  "ui_strings",
  {
    key: text("key").primaryKey().notNull(),
    value: text("value").notNull(),
    group: text("group").notNull(),
    label: text("label"),
    help: text("help"),
    updatedBy: text("updated_by").references(() => users.id),
    updatedAt: utcTimestamp("updated_at").notNull().default(utcNow),
  },
  (t) => [
    ...columnChecks("ui_strings", t),
    lengthCheck("ui_strings_key_length", t.key, 80),index("ui_strings_group_idx").on(t.group)],
);

// The graphic carries its own words, so the title is both the admin label and the alt text.
// Featured stories lead, then the most recently published.
export const successStories = sqliteTable(
  "success_stories",
  {
    ...base,
    status: text("status", { enum: contentStatus.enumValues }).notNull().default("draft"),
    publishedAt: utcTimestamp("published_at"),
    title: text("title").notNull(),
    imageId: text("image_id").references(() => mediaAssets.id),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    ...columnChecks("success_stories", t),index("success_stories_status_featured_idx").on(t.status, t.isFeatured, t.publishedAt)],
);

// A review Google already carries. reviewedOn is the month Google prints under the name, so the
// day is never shown and never matters.
export const reviews = sqliteTable(
  "reviews",
  {
    ...base,
    status: text("status", { enum: contentStatus.enumValues }).notNull().default("draft"),
    publishedAt: utcTimestamp("published_at"),
    name: text("name").notNull(),
    avatarId: text("avatar_id").references(() => mediaAssets.id),
    reviewedOn: text("reviewed_on").notNull(),
    quote: text("quote").notNull(),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    ...columnChecks("reviews", t),index("reviews_status_featured_idx").on(t.status, t.isFeatured, t.reviewedOn)],
);
