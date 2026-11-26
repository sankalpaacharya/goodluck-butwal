import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { columnChecks, lengthCheck } from "./columns";
import { base, publishing } from "./core";
import { officeScope, serviceCategory } from "./enums";

export const destinations = sqliteTable(
  "destinations",
  {
    ...base,
    ...publishing,
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    countryCode: text("country_code"),
    tagline: text("tagline"),
    factPill: text("fact_pill"),
    overviewHtml: text("overview_html"),
    academicHtml: text("academic_html"),
    workHtml: text("work_html"),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
    // false renders the card but routes it to the booking form, which is New Zealand today.
    hasPage: integer("has_page", { mode: "boolean" }).notNull().default(true),
    highlights: text("highlights", { mode: "json" }).$type<{ label: string; value: string; note?: string }[]>(),
    why: text("why", { mode: "json" }).$type<{ text: string }[]>(),
    checklist: text("checklist", { mode: "json" }).$type<{ text: string }[]>(),
    intakes: text("intakes", { mode: "json" }).$type<{ month: string; note?: string }[]>(),
    migration: text("migration", { mode: "json" }).$type<{ title: string; body: string; icon?: string }[]>(),
    costs: text("costs", { mode: "json" }).$type<
      { label: string; amount: number; currency: string; note?: string }[]
    >(),
    help: text("help", { mode: "json" }).$type<{ title: string; body: string }[]>(),
  },
  (t) => [
    ...columnChecks("destinations", t),index("destinations_status_sort_idx").on(t.status, t.sortOrder)],
);

export const destinationFaqs = sqliteTable("destination_faqs", {
  ...base,
  destinationId: text("destination_id")
    .notNull()
    .references(() => destinations.id, { onDelete: "cascade" }),
  question: text("question").notNull(),
  answerHtml: text("answer_html").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [
  ...columnChecks("destination_faqs", t),
]);

export const services = sqliteTable(
  "services",
  {
    ...base,
    ...publishing,
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    category: text("category", { enum: serviceCategory.enumValues }).notNull(),
    officeScope: text("office_scope", { enum: officeScope.enumValues }).notNull().default("both"),
    summary: text("summary"),
    introHtml: text("intro_html"),
    steps: text("steps", { mode: "json" }).$type<{ title: string; body: string }[]>(),
    facts: text("facts", { mode: "json" }).$type<{ label: string; value: string }[]>(),
    documents: text("documents", { mode: "json" }).$type<{ label: string }[]>(),
    tone: text("tone"),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    ...columnChecks("services", t),
    lengthCheck("services_tone_length", t.tone, 20),
    index("services_category_status_idx").on(t.category, t.status),
    index("services_scope_status_idx").on(t.officeScope, t.status),
  ],
);

export const serviceFaqs = sqliteTable("service_faqs", {
  ...base,
  serviceId: text("service_id")
    .notNull()
    .references(() => services.id, { onDelete: "cascade" }),
  question: text("question").notNull(),
  answerHtml: text("answer_html").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [
  ...columnChecks("service_faqs", t),
]);
