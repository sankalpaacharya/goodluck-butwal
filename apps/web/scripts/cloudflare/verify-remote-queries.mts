import { execFileSync } from "node:child_process";
import { chmod, mkdir, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { sql, type SQL } from "drizzle-orm";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { caseInsensitiveContains, caseInsensitiveLike } from "../../src/lib/database/search";

const accountId = "7877c8475bde5e0ffbcbac50140677d3";
const databaseId = "5e6e6c2f-6b56-416a-9ba9-38da882a5036";
const outputDirectory = process.argv[2];
if (!outputDirectory) throw new Error("A private report directory is required");
await mkdir(outputDirectory, { recursive: true, mode: 0o700 });
await chmod(outputDirectory, 0o700);
const privateFile = async (name: string, value: unknown) => writeFile(resolve(outputDirectory, name), JSON.stringify(value, null, 2), { mode: 0o600 });
const envelope = z.object({ success: z.boolean(), result: z.unknown(), errors: z.array(z.object({ code: z.union([z.string(), z.number()]) }).passthrough()).optional() });
const results: { name: string; passed: boolean; status: number; errorCodes: (string | number)[] }[] = [];
try {
  const credentials = z.object({ token: z.string().min(1) }).parse(JSON.parse(execFileSync(process.execPath, [resolve("apps/web/node_modules/wrangler/bin/wrangler.js"), "auth", "token", "--json"], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_LOG_PATH: resolve(outputDirectory, "wrangler.log") },
  })));
  const headers = { Authorization: `Bearer ${credentials.token}`, "Content-Type": "application/json" };
  const accountEndpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}`;
  const endpoint = `${accountEndpoint}/d1/database/${databaseId}`;
  async function request(url: string, name: string, body?: { sql: string; params: unknown[] }) {
    const response = await fetch(url, { headers, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) });
    const raw: unknown = await response.json();
    await privateFile(`${name}.json`, raw);
    if (/product\s*studio/i.test(JSON.stringify(raw))) throw new Error("ExcludedResourceEncountered");
    return { response, data: envelope.parse(raw) };
  }
  const account = await request(accountEndpoint, "account");
  const identity = z.object({ id: z.literal(accountId), name: z.string().regex(/grgbimal/i) }).safeParse(account.data.result);
  if (!account.response.ok || !account.data.success || !identity.success) throw new Error("AccountIdentityVerificationFailed");
  const database = await request(endpoint, "database");
  const metadata = z.object({ uuid: z.literal(databaseId), name: z.literal("goodluck") }).safeParse(database.data.result);
  if (!database.response.ok || !database.data.success || !metadata.success) throw new Error("DatabaseIdentityVerificationFailed");
  const longTerm = "x".repeat(99) + "z";
  const cases: { name: string; expression: SQL; expected: number | null | "error" }[] = [
    { name: "accent-lower", expression: caseInsensitiveLike(sql`${"École"}`, "%école%"), expected: 1 },
    { name: "accent-upper", expression: caseInsensitiveLike(sql`${"école"}`, "%ÉCOLE%"), expected: 1 },
    { name: "sharp-s-capital", expression: caseInsensitiveLike(sql`${"STRAẞE"}`, "%straße%"), expected: 1 },
    { name: "sharp-s-no-expansion", expression: caseInsensitiveLike(sql`${"Straße"}`, "%STRASSE%"), expected: 0 },
    { name: "wildcards", expression: caseInsensitiveLike(sql`${"yearXone"}`, "%year_one%"), expected: 1 },
    { name: "wildcard-empty", expression: caseInsensitiveLike(sql`${""}`, "%"), expected: 1 },
    { name: "unicode-one", expression: caseInsensitiveLike(sql`${"École"}`, "_cole"), expected: 1 },
    ...["%", "_", "\\"].map((character, index) => ({ name: `literal-${index}`, expression: caseInsensitiveContains(sql`${`prefix${character}suffix`}`, character), expected: 1 })),
    { name: "escaped-literals", expression: caseInsensitiveLike(sql`${"100%_\\"}`, "100\\%\\_\\\\"), expected: 1 },
    { name: "null", expression: caseInsensitiveLike(sql`${null}`, "%"), expected: null },
    { name: "long-admin", expression: caseInsensitiveLike(sql`${longTerm}`, `%${longTerm}%`), expected: 1 },
    { name: "long-public", expression: caseInsensitiveContains(sql`${longTerm}`, longTerm), expected: 1 },
    { name: "long-no-truncation", expression: caseInsensitiveContains(sql`${longTerm}`, "x".repeat(99) + "y"), expected: 0 },
    { name: "trailing-escape-null", expression: caseInsensitiveLike(sql`${null}`, "\\"), expected: null },
    { name: "trailing-escape-empty", expression: caseInsensitiveLike(sql`${""}`, "\\"), expected: 0 },
    { name: "trailing-escape-unreached", expression: caseInsensitiveLike(sql`${"a"}`, "z\\"), expected: 0 },
    { name: "trailing-escape-consumed", expression: caseInsensitiveLike(sql`${"a"}`, "a\\"), expected: 0 },
    { name: "trailing-escape-error", expression: caseInsensitiveLike(sql`${"ab"}`, "a\\"), expected: "error" },
  ];
  const budget = new SQLiteSyncDialect().sqlToQuery(sql.join(Array.from({ length: 14 }, () => caseInsensitiveLike(sql`'constant'`, `%${longTerm}%`)), sql` or `));
  const sqlBytes = Buffer.byteLength(budget.sql);
  if (sqlBytes >= 100_000 || budget.params.length > 100) throw new Error("StatementBudgetExceeded");
  cases.push({ name: "fourteen-public-predicates", expression: sql`(${sql.join(Array.from({ length: 14 }, () => caseInsensitiveLike(sql`'constant'`, `%${longTerm}%`)), sql` or `)})`, expected: 0 });
  for (const entry of cases) {
    const query = new SQLiteSyncDialect().sqlToQuery(sql`select ${entry.expression} as matched`);
    if (Buffer.byteLength(query.sql) >= 100_000 || query.params.length > 100) throw new Error("StatementBudgetExceeded");
    const { response, data } = await request(`${endpoint}/query`, entry.name, query);
    const rows = z.array(z.object({ results: z.array(z.object({ matched: z.number().nullable() })) })).safeParse(data.result);
    const passed = entry.expected === "error" ? !data.success && !response.ok : response.ok && data.success && rows.success && rows.data[0]?.results[0]?.matched === entry.expected;
    results.push({ name: entry.name, passed, status: response.status, errorCodes: data.errors?.map((error) => error.code) ?? [] });
  }
  const report = { accountVerified: true, databaseVerified: true, passed: results.filter((result) => result.passed).length, failed: results.filter((result) => !result.passed).length, sqlBytes, parameters: budget.params.length, cases: results };
  await privateFile("report.json", report);
  console.log(JSON.stringify(report));
  if (report.failed) process.exitCode = 1;
} catch (error) {
  await privateFile("failure.json", error instanceof Error ? { name: error.name, message: error.message } : { name: "UnknownFailure" });
  console.error(JSON.stringify({ remoteQueryVerificationFailed: true, errorType: error instanceof Error ? error.name : "UnknownFailure", casesCompleted: results.length }));
  process.exitCode = 1;
} finally {
  for (const entry of await readdir(outputDirectory, { withFileTypes: true })) {
    if (entry.isFile()) await chmod(resolve(outputDirectory, entry.name), 0o600);
  }
}
