import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { columnChecks, utcTimestamp } from "./columns";
import { desc, sql } from "drizzle-orm";
import { base, mediaAssets, offices, publishing, users } from "./core";
import { eventType, regStatus } from "./enums";
import { destinations } from "./destinations";

export const postCategories = sqliteTable("post_categories", {
  ...base,
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [
  ...columnChecks("post_categories", t),
]);

export const tags = sqliteTable("tags", {
  ...base,
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
}, (t) => [
  ...columnChecks("tags", t),
]);

export const postTags = sqliteTable(
  "post_tags",
  {
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [
    ...columnChecks("post_tags", t),
    primaryKey({ columns: [t.postId, t.tagId] }),
    index("post_tags_tag_idx").on(t.tagId),
  ],
);

export const posts = sqliteTable(
  "posts",
  {
    ...base,
    ...publishing,
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    excerpt: text("excerpt"),
    bodyHtml: text("body_html"),
    bannerImageId: text("banner_image_id").references(() => mediaAssets.id),
    categoryId: text("category_id").references(() => postCategories.id),
    // null means the post belongs to both offices.
    officeId: text("office_id").references(() => offices.id),
    destinationId: text("destination_id").references(() => destinations.id),
    authorId: text("author_id").references(() => users.id),
    authorDisplayName: text("author_display_name"),
    readingMinutes: integer("reading_minutes"),
  },
  (t) => [
    ...columnChecks("posts", t),
    index("posts_status_published_idx").on(t.status, desc(t.publishedAt)),
    index("posts_category_status_idx").on(t.categoryId, t.status),
  ],
);

export const events = sqliteTable(
  "events",
  {
    ...base,
    ...publishing,
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    eventType: text("event_type", { enum: eventType.enumValues }).notNull(),
    officeId: text("office_id").references(() => offices.id),
    summary: text("summary"),
    descriptionHtml: text("description_html"),
    coverImageId: text("cover_image_id").references(() => mediaAssets.id),
    startsAt: utcTimestamp("starts_at").notNull(),
    endsAt: utcTimestamp("ends_at"),
    isOnline: integer("is_online", { mode: "boolean" }).notNull().default(false),
    onlineUrl: text("online_url"),
    venueName: text("venue_name"),
    venueAddress: text("venue_address"),
    mapsEmbedUrl: text("maps_embed_url"),
    capacity: integer("capacity"),
    registrationEnabled: integer("registration_enabled", { mode: "boolean" }).notNull().default(true),
    registrationDeadline: utcTimestamp("registration_deadline"),
  },
  (t) => [
    ...columnChecks("events", t),index("events_office_starts_idx").on(t.officeId, t.startsAt)],
);

export const eventRegistrations = sqliteTable(
  "event_registrations",
  {
    ...base,
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    attendees: integer("attendees").notNull().default(1),
    notes: text("notes"),
    status: text("status", { enum: regStatus.enumValues }).notNull().default("registered"),
    sourcePage: text("source_page"),
    ipHash: text("ip_hash"),
  },
  (t) => [
    ...columnChecks("event_registrations", t),
    uniqueIndex("event_registrations_event_email_idx").on(t.eventId, sql`lower(${t.email})`),
  ],
);

