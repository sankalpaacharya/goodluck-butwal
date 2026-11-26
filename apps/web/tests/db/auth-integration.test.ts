import { setupD1Fixture } from "./fixture";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { accounts, sessions, users } from "@goodluck/db/schema";
import { auth } from "@/lib/auth";
import { db } from "@/lib/database";
import { sendEmail } from "@/lib/email";

vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));

const password = "Local-fixture-password-12345";
const email = "auth-active@example.invalid";
const inactiveEmail = "auth-inactive@example.invalid";
const runtimeSchema = z.object({ seededHashValid: z.boolean(), wrongPasswordRejected: z.boolean(), generatedHashValid: z.boolean() });
let runtimeResult: z.infer<typeof runtimeSchema> | undefined;
let runtimeDirectory: string | undefined;

beforeAll(async () => {
  runtimeDirectory = await mkdtemp(join(tmpdir(), "goodluck-auth-runtime-"));
  vi.stubEnv("WRANGLER_LOG_PATH", join(runtimeDirectory, "wrangler.log"));
  vi.stubEnv("WRANGLER_REGISTRY_PATH", join(runtimeDirectory, "registry"));
  vi.stubEnv("CLOUDFLARE_DEV_REGISTRY_PATH", join(runtimeDirectory, "registry"));
  const workerPath = join(runtimeDirectory, "worker.mjs");
  const configPath = join(runtimeDirectory, "wrangler.jsonc");
  const cryptoModule = createRequire(import.meta.url).resolve("better-auth/crypto");
  await writeFile(workerPath, `
    import { hashPassword, verifyPassword } from ${JSON.stringify(cryptoModule)};
    export default {
      async fetch(request) {
        const body = await request.json();
        if (typeof body.hash !== "string" || typeof body.password !== "string") return new Response(null, { status: 400 });
        const generated = await hashPassword(body.password);
        return Response.json({
          seededHashValid: await verifyPassword({ hash: body.hash, password: body.password }),
          wrongPasswordRejected: !(await verifyPassword({ hash: body.hash, password: body.password + "-wrong" })),
          generatedHashValid: await verifyPassword({ hash: generated, password: body.password }),
        });
      },
    };
  `);
  await writeFile(configPath, JSON.stringify({
    name: "goodluck-auth-runtime-test", main: workerPath,
    compatibility_date: "2026-11-15", compatibility_flags: ["nodejs_compat"],
  }));
  const { unstable_dev } = await import("wrangler");
  const worker = await unstable_dev(workerPath, {
    config: configPath, envFiles: [], local: true, persist: false, logLevel: "error",
    experimental: { disableExperimentalWarning: true, disableDevRegistry: true, forceLocal: true, watch: false, showInteractiveDevSession: false },
  });
  try {
    const response = await worker.fetch("http://localhost/", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hash: await hashPassword(password), password }),
    });
    expect(response.status).toBe(200);
    const detail: unknown = await response.json();
    runtimeResult = runtimeSchema.parse(detail);
  } finally {
    await worker.stop();
  }
}, 30_000);

afterAll(async () => {
  if (runtimeDirectory) await rm(runtimeDirectory, { recursive: true, force: true });
});

setupD1Fixture();

let activeId: string;
let inactiveId: string;

beforeAll(async () => {
  activeId = (await auth.api.signUpEmail({ body: { name: "Fixture Active", email, password } })).user.id;
  inactiveId = (await auth.api.signUpEmail({ body: { name: "Fixture Inactive", email: inactiveEmail, password } })).user.id;
  await db.update(users).set({ isActive: false }).where(eq(users.id, inactiveId));
});

function signIn(address: string, suppliedPassword: string) {
  return auth.handler(new Request("http://localhost:3000/api/auth/sign-in/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ email: address, password: suppliedPassword }),
  }));
}

test("installed password hashing and existing Node hashes work in a node-compatible Worker", () => {
  expect(runtimeResult).toEqual({ seededHashValid: true, wrongPasswordRejected: true, generatedHashValid: true });
});

test("a persisted credential signs in and retrieves the same user and session", async () => {
  const [before] = await db.select().from(accounts).where(eq(accounts.userId, activeId));
  expect(before.password).not.toBe(password);
  const response = await signIn(email, password);
  expect(response.status).toBe(200);
  const cookie = response.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  const current = await auth.api.getSession({ headers: new Headers({ Cookie: cookie }) });

  expect(current?.user.id).toBe(activeId);
  expect(current?.user.isActive).toBe(true);
  expect(current?.user.role).toBe("member");
  expect(current?.session.userId).toBe(activeId);
  expect(current?.session.expiresAt).toBeInstanceOf(Date);
  expect(current && current.session.expiresAt.getTime() - Date.now()).toBeGreaterThan(6 * 24 * 60 * 60 * 1000);
  const [after] = await db.select().from(accounts).where(eq(accounts.userId, activeId));
  expect(after.password).toBe(before.password);
  expect(sendEmail).not.toHaveBeenCalled();
});

test("a wrong password creates no session", async () => {
  const before = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, activeId));
  expect((await signIn(email, "Local-fixture-wrong-password")).status).toBe(401);
  expect(await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, activeId))).toEqual(before);
});

test("the inactive-user hook refuses a correct password without a session", async () => {
  expect((await signIn(inactiveEmail, password)).status).toBe(403);
  expect(await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, inactiveId))).toEqual([]);
});

test("HTTP signup remains forbidden while trusted account creation works", async () => {
  const address = "auth-uninvited@example.invalid";
  const response = await auth.handler(new Request("http://localhost:3000/api/auth/sign-up/email", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ name: "Fixture Uninvited", email: address, password }),
  }));
  expect(response.status).toBe(403);
  expect(await db.select({ id: users.id }).from(users).where(eq(users.email, address))).toEqual([]);
  expect(sendEmail).not.toHaveBeenCalled();
});
