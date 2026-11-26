import { index, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { desc } from "drizzle-orm";
import { columnChecks, utcNow, utcTimestamp } from "./columns";
import { base, offices, users } from "./core";
import { consultationStatus, contactMethod, enquiryStatus } from "./enums";
import { destinations, services } from "./destinations";

// No created_by: nobody is signed in when a visitor submits the form.
export const enquiries = sqliteTable(
  "enquiries",
  {
    id: text("id").primaryKey().notNull().$defaultFn(() => crypto.randomUUID()),
    createdAt: utcTimestamp("created_at").notNull().default(utcNow),
    updatedAt: utcTimestamp("updated_at").notNull().default(utcNow),
    updatedBy: text("updated_by").references(() => users.id),
    referenceCode: text("reference_code").notNull().unique(),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    currentLocation: text("current_location"),
    destinationId: text("destination_id").references(() => destinations.id),
    serviceId: text("service_id").references(() => services.id),
    officeId: text("office_id").references(() => offices.id),
    message: text("message"),
    sourcePage: text("source_page"),
    referrer: text("referrer"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    status: text("status", { enum: enquiryStatus.enumValues }).notNull().default("new"),
    assignedTo: text("assigned_to").references(() => users.id),
    internalNotes: text("internal_notes"),
    ipHash: text("ip_hash"),
  },
  (t) => [
    ...columnChecks("enquiries", t),index("enquiries_office_status_created_idx").on(t.officeId, t.status, desc(t.createdAt))],
);

// A request, not a booking. It holds no slot, staff confirm by hand.
export const consultations = sqliteTable(
  "consultations",
  {
    ...base,
    referenceCode: text("reference_code").notNull().unique(),
    officeId: text("office_id").references(() => offices.id),
    serviceId: text("service_id").references(() => services.id),
    preferredDate: text("preferred_date"),
    preferredTime: text("preferred_time"),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    preferredContactMethod: text("preferred_contact_method", { enum: contactMethod.enumValues }),
    notes: text("notes"),
    status: text("status", { enum: consultationStatus.enumValues }).notNull().default("pending"),
    assignedTo: text("assigned_to").references(() => users.id),
    internalNotes: text("internal_notes"),
    confirmedAt: utcTimestamp("confirmed_at"),
    sourcePage: text("source_page"),
    ipHash: text("ip_hash"),
  },
  (t) => [
    ...columnChecks("consultations", t),
    index("consultations_office_status_date_idx").on(t.officeId, t.status, t.preferredDate),
  ],
);
