import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { arrayCheck, columnChecks, decimalMoney, lengthCheck, moneyCheck } from "./columns";
import { base, mediaAssets, publishing } from "./core";
import { qualificationLevel } from "./enums";
import { destinations } from "./destinations";

export const institutions = sqliteTable(
  "institutions",
  {
    ...base,
    ...publishing,
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    logoId: text("logo_id").references(() => mediaAssets.id),
    destinationId: text("destination_id").references(() => destinations.id),
    country: text("country"),
    city: text("city"),
    websiteUrl: text("website_url"),
    descriptionHtml: text("description_html"),
    isPartner: integer("is_partner", { mode: "boolean" }).notNull().default(false),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    ...columnChecks("institutions", t),index("institutions_destination_status_idx").on(t.destinationId, t.status)],
);

export const institutionImages = sqliteTable("institution_images", {
  ...base,
  institutionId: text("institution_id")
    .notNull()
    .references(() => institutions.id, { onDelete: "cascade" }),
  mediaId: text("media_id")
    .notNull()
    .references(() => mediaAssets.id),
  caption: text("caption"),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [
  ...columnChecks("institution_images", t),
]);

export const courseCategories = sqliteTable("course_categories", {
  ...base,
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [
  ...columnChecks("course_categories", t),
]);

export const courses = sqliteTable(
  "courses",
  {
    ...base,
    ...publishing,
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    institutionId: text("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "cascade" }),
    destinationId: text("destination_id").references(() => destinations.id),
    country: text("country"),
    qualificationLevel: text("qualification_level", { enum: qualificationLevel.enumValues }),
    categoryId: text("category_id").references(() => courseCategories.id),
    durationMonths: integer("duration_months"),
    durationLabel: text("duration_label"),
    intakes: text("intakes", { mode: "json" }).$type<string[]>(),
    tuitionFeeMin: decimalMoney("tuition_fee_min"),
    tuitionFeeMax: decimalMoney("tuition_fee_max"),
    tuitionCurrency: text("tuition_currency"),
    descriptionHtml: text("description_html"),
    entryRequirementsHtml: text("entry_requirements_html"),
  },
  (t) => [
    ...columnChecks("courses", t),
    lengthCheck("courses_tuition_currency_length", t.tuitionCurrency, 3),
    moneyCheck("courses_tuition_fee_min_decimal", t.tuitionFeeMin),
    moneyCheck("courses_tuition_fee_max_decimal", t.tuitionFeeMax),
    arrayCheck("courses_intakes_array", t.intakes),
    index("courses_institution_idx").on(t.institutionId),
    index("courses_destination_level_category_idx").on(
      t.destinationId,
      t.qualificationLevel,
      t.categoryId,
    ),
  ],
);
