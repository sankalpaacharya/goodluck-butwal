export const contentStatus = { enumValues: ["draft", "published", "archived"] as const };

export const userRole = { enumValues: ["admin", "member"] as const };

export const mediaKind = { enumValues: ["static", "cloudinary", "r2"] as const };

export const officeScope = { enumValues: ["both", "au", "np"] as const };

export const serviceCategory = { enumValues: [
  "education",
  "study_abroad",
  "test_prep",
  "migration",
] as const };

export const qualificationLevel = { enumValues: [
  "foundation",
  "english_language",
  "certificate",
  "diploma",
  "advanced_diploma",
  "bachelor",
  "graduate_certificate",
  "graduate_diploma",
  "master",
  "doctorate",
] as const };

export const testType = { enumValues: ["ielts", "pte"] as const };

export const batchMode = { enumValues: ["in_person", "online", "hybrid"] as const };

export const batchStatus = { enumValues: [
  "open",
  "filling_fast",
  "full",
  "closed",
  "completed",
] as const };

export const eventType = { enumValues: [
  "seminar",
  "education_fair",
  "webinar",
  "workshop",
  "info_session",
] as const };

export const regStatus = { enumValues: ["registered", "attended", "cancelled"] as const };

export const contactMethod = { enumValues: ["email", "phone", "whatsapp"] as const };

export const consultationStatus = { enumValues: [
  "pending",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
] as const };

export const enquiryStatus = { enumValues: [
  "new",
  "in_progress",
  "contacted",
  "converted",
  "closed",
  "spam",
] as const };
