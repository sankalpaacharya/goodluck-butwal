import { setupD1Fixture } from "./fixture";
import { expect, test } from "vitest";
import { consultations } from "@goodluck/db/schema";
import { listConsultations, PAGE_SIZE } from "@/features/leads/queries";
import { db } from "@/lib/database";

setupD1Fixture();

test("pending requests still flag the same slot across a page boundary", async () => {
  const slot = { preferredDate: "2027-06-01", preferredTime: "10:00" };
  for (let index = 0; index <= PAGE_SIZE; index++) {
    await db.insert(consultations).values({
      ...slot,
      referenceCode: `clash-${index}`,
      fullName: "Fixture visitor",
      email: `visitor-${index}@example.test`,
    });
  }

  const actor = { id: "admin", role: "admin", officeId: null, isActive: true } as const;
  const secondPage = await listConsultations(actor, { page: 2 });

  expect(secondPage.rows).toHaveLength(1);
  expect(secondPage.rows[0].clashes).toBe(true);
});
