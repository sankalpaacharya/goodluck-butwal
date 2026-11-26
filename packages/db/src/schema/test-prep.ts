import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { arrayCheck, columnChecks, decimalMoney, lengthCheck, moneyCheck } from "./columns";
import { sql } from "drizzle-orm";
import { base, mediaAssets, offices, publishing } from "./core";
import { batchMode, batchStatus, regStatus, testType } from "./enums";
import { teamMembers } from "./people";

export const testPrepCourses = sqliteTable("test_prep_courses", {
  ...base,
  ...publishing,
  slug: text("slug").notNull().unique(),
  testType: text("test_type", { enum: testType.enumValues }).notNull(),
  name: text("name").notNull(),
  officeId: text("office_id").references(() => offices.id),
  summary: text("summary"),
  descriptionHtml: text("description_html"),
  syllabus: text("syllabus", { mode: "json" }).$type<{ title: string; body: string }[]>(),
  heroImageId: text("hero_image_id").references(() => mediaAssets.id),
  defaultFee: decimalMoney("default_fee"),
  feeCurrency: text("fee_currency").notNull().default("NPR"),
}, (t) => [
  ...columnChecks("test_prep_courses", t),
  lengthCheck("test_prep_courses_fee_currency_length", t.feeCurrency, 3),
  moneyCheck("test_prep_courses_default_fee_decimal", t.defaultFee),
]);

export const testPrepBatches = sqliteTable(
  "test_prep_batches",
  {
    ...base,
    courseId: text("course_id")
      .notNull()
      .references(() => testPrepCourses.id, { onDelete: "cascade" }),
    batchName: text("batch_name").notNull(),
    startDate: text("start_date").notNull(),
    endDate: text("end_date"),
    // 0 is Sunday. Times are office-local, read with the office timezone.
    scheduleDays: text("schedule_days", { mode: "json" }).$type<number[]>(),
    startTime: text("start_time"),
    endTime: text("end_time"),
    mode: text("mode", { enum: batchMode.enumValues }).notNull().default("in_person"),
    trainerId: text("trainer_id").references(() => teamMembers.id),
    totalSeats: integer("total_seats").notNull(),
    seatsTaken: integer("seats_taken").notNull().default(0),
    fee: decimalMoney("fee"),
    status: text("status", { enum: batchStatus.enumValues }).notNull().default("open"),
    notes: text("notes"),
  },
  (t) => [
    ...columnChecks("test_prep_batches", t),
    moneyCheck("test_prep_batches_fee_decimal", t.fee),
    arrayCheck("test_prep_batches_schedule_days_array", t.scheduleDays),
    index("test_prep_batches_course_start_idx").on(t.courseId, t.startDate),
    check("test_prep_batches_seats_fit", sql`${t.seatsTaken} <= ${t.totalSeats}`),
  ],
);

export const testPrepRegistrations = sqliteTable("test_prep_registrations", {
  ...base,
  batchId: text("batch_id")
    .notNull()
    .references(() => testPrepBatches.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  notes: text("notes"),
  status: text("status", { enum: regStatus.enumValues }).notNull().default("registered"),
  sourcePage: text("source_page"),
  ipHash: text("ip_hash"),
}, (t) => [
  ...columnChecks("test_prep_registrations", t),
]);
