import { expect, test } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

async function scanFixture(contents) {
  const directory = await mkdtemp(join(tmpdir(), "goodluck-secret-scan-"));
  try {
    const original = join(directory, "source.env");
    const runtime = join(directory, "runtime.json");
    const artifact = join(directory, "artifact");
    const report = join(directory, "report.json");
    await mkdir(artifact);
    await writeFile(original, "BETTER_AUTH_SECRET=fixture-auth-private\nTURNSTILE_SECRET_KEY=fixture-original-private\n", { mode: 0o600 });
    await writeFile(runtime, JSON.stringify({ BETTER_AUTH_SECRET: "fixture-auth-private", TURNSTILE_SECRET_KEY: "fixture-active-private", NEXT_PUBLIC_TURNSTILE_SITE_KEY: "fixture-public-sitekey" }), { mode: 0o600 });
    await writeFile(join(artifact, "worker.js.map"), contents);
    const result = spawnSync(process.execPath, [resolve("scripts/cloudflare/scan-build-secrets.mjs"), original, artifact, report, runtime], { encoding: "utf8" });
    return { exit: result.status, report: JSON.parse(await readFile(report, "utf8")) };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("an active replacement secret in a source map blocks upload even when originals are absent", async () => {
  const result = await scanFixture("fixture-active-private");
  expect(result.exit).toBe(1);
  expect(result.report.matches).toHaveLength(1);
});

test("public site keys remain deployable while original and active private values are all checked", async () => {
  const result = await scanFixture("fixture-public-sitekey");
  expect(result.exit).toBe(0);
  expect(result.report.matches).toEqual([]);
  expect(result.report.checkedNames).toHaveLength(3);
});
