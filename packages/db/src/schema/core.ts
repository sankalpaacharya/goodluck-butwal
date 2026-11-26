import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { desc } from "drizzle-orm";
import { columnChecks, lengthCheck, utcNow, utcTimestamp } from "./columns";
// users, offices and media_assets reference each other, and TypeScript cannot infer a table
// type across a file cycle, so these three must stay in one module.
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { contentStatus, mediaKind, userRole } from "./enums";

export const base = {
  id: text("id").primaryKey().notNull().$defaultFn(() => crypto.randomUUID()),
  createdAt: utcTimestamp("created_at").notNull().default(utcNow),
  updatedAt: utcTimestamp("updated_at").notNull().default(utcNow),
  createdBy: text("created_by").references((): AnySQLiteColumn => users.id),
  updatedBy: text("updated_by").references((): AnySQLiteColumn => users.id),
};

export const publishing = {
  status: text("status", { enum: contentStatus.enumValues }).notNull().default("draft"),
  publishedAt: utcTimestamp("published_at"),
  sortOrder: integer("sort_order").notNull().default(0),
};

export const users = sqliteTable("users", {
  id: text("id").primaryKey().notNull(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  role: text("role", { enum: userRole.enumValues }).notNull().default("member"),
  officeId: text("office_id").references((): AnySQLiteColumn => offices.id),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: utcTimestamp("created_at").notNull().default(utcNow),
  updatedAt: utcTimestamp("updated_at").notNull().default(utcNow),
}, (t) => [
  ...columnChecks("users", t),
]);

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey().notNull(),
  expiresAt: utcTimestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: utcTimestamp("created_at").notNull().default(utcNow),
  updatedAt: utcTimestamp("updated_at").notNull().default(utcNow),
}, (t) => [
  ...columnChecks("sessions", t),
]);

export const accounts = sqliteTable("accounts", {
  id: text("id").primaryKey().notNull(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: utcTimestamp("access_token_expires_at"),
  refreshTokenExpiresAt: utcTimestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: utcTimestamp("created_at").notNull().default(utcNow),
  updatedAt: utcTimestamp("updated_at").notNull().default(utcNow),
}, (t) => [
  ...columnChecks("accounts", t),
]);

export const verifications = sqliteTable("verifications", {
  id: text("id").primaryKey().notNull(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: utcTimestamp("expires_at").notNull(),
  createdAt: utcTimestamp("created_at").notNull().default(utcNow),
  updatedAt: utcTimestamp("updated_at").notNull().default(utcNow),
}, (t) => [
  ...columnChecks("verifications", t),
]);

type OpeningHours = { day: number; open: string; close: string; closed: boolean }[];

// The same shape as the site-wide social_links setting, so one office can point at its own
// accounts while another falls back to nothing.
type SocialLink = { label: string; href: string; icon: string };

export const offices = sqliteTable("offices", {
  ...base,
  ...publishing,
  slug: text("slug").notNull().unique(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  country: text("country").notNull(),
  timezone: text("timezone").notNull(),
  addressLine1: text("address_line1"),
  addressLine2: text("address_line2"),
  city: text("city"),
  state: text("state"),
  postcode: text("postcode"),
  phone: text("phone"),
  phoneDisplay: text("phone_display"),
  whatsapp: text("whatsapp"),
  email: text("email"),
  mapsUrl: text("maps_url"),
  mapsEmbedUrl: text("maps_embed_url"),
  openingHours: text("opening_hours", { mode: "json" }).$type<OpeningHours>(),
  socialLinks: text("social_links", { mode: "json" }).$type<SocialLink[]>(),
  profileHtml: text("profile_html"),
  credentialsHtml: text("credentials_html"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
}, (t) => [
  ...columnChecks("offices", t),
  lengthCheck("offices_code_length", t.code, 2),
]);

export const mediaAssets = sqliteTable(
  "media_assets",
  {
    ...base,
    kind: text("kind", { enum: mediaKind.enumValues }).notNull(),
    type: text("type").notNull(),
    staticPath: text("static_path"),
    cloudinaryPublicId: text("cloudinary_public_id"),
    filename: text("filename"),
    mimeType: text("mime_type"),
    sizeBytes: integer("size_bytes"),
    width: integer("width"),
    height: integer("height"),
    altText: text("alt_text"),
    caption: text("caption"),
    folder: text("folder").notNull().default("general"),
    officeId: text("office_id").references(() => offices.id),
    uploadedBy: text("uploaded_by").references(() => users.id),
  },
  (t) => [
    ...columnChecks("media_assets", t),
    index("media_assets_kind_folder_created_idx").on(t.kind, t.folder, desc(t.createdAt)),
    // Multiple null paths remain valid for uploaded assets.
    uniqueIndex("media_assets_static_path_idx").on(t.staticPath),
  ],
);
