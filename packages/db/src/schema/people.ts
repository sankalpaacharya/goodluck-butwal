import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { arrayCheck, columnChecks } from "./columns";
import { base, mediaAssets, offices, publishing } from "./core";
import { institutions } from "./institutions";

export const teamMembers = sqliteTable(
  "team_members",
  {
    ...base,
    ...publishing,
    officeId: text("office_id").references(() => offices.id),
    slug: text("slug").notNull().unique(),
    fullName: text("full_name").notNull(),
    position: text("position"),
    photoId: text("photo_id").references(() => mediaAssets.id),
    bioHtml: text("bio_html"),
    qualifications: text("qualifications", { mode: "json" }).$type<string[]>(),
    expertise: text("expertise", { mode: "json" }).$type<string[]>(),
    email: text("email"),
    phone: text("phone"),
    linkedinUrl: text("linkedin_url"),
    facebookUrl: text("facebook_url"),
    instagramUrl: text("instagram_url"),
    tiktokUrl: text("tiktok_url"),
    isCoFounder: integer("is_co_founder", { mode: "boolean" }).notNull().default(false),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    ...columnChecks("team_members", t),
    arrayCheck("team_members_qualifications_array", t.qualifications),
    arrayCheck("team_members_expertise_array", t.expertise),index("team_members_office_status_idx").on(t.officeId, t.status)],
);

export const partners = sqliteTable(
  "partners",
  {
    ...base,
    ...publishing,
    name: text("name").notNull(),
    logoId: text("logo_id").references(() => mediaAssets.id),
    websiteUrl: text("website_url"),
    institutionId: text("institution_id").references(() => institutions.id),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    ...columnChecks("partners", t),index("partners_status_sort_idx").on(t.status, t.sortOrder)],
);
