import { readFile, writeFile, mkdir, chmod } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { convertedTables, rowDigest as digest, sqlIdentifier as identifier } from "./snapshot-data.mjs";

const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve("wrangler/package.json"));
const { Miniflare, convertV4MiniflareOptions } = wranglerRequire("miniflare");
const [snapshotFile, baselineFile, outputDirectory, wranglerConfig, persistenceDirectory] = process.argv.slice(2);
if (!snapshotFile || !baselineFile || !outputDirectory) throw new Error("Snapshot, D1 baseline and private output directory are required");

let miniflare;
let platform;
try {
  const snapshot = JSON.parse(await readFile(snapshotFile, "utf8"));
  const baseline = await readFile(baselineFile, "utf8");
  const directory = resolve(outputDirectory);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);
  let db;
  if (wranglerConfig) {
    const { getPlatformProxy } = require("wrangler");
    platform = await getPlatformProxy({ configPath: resolve(wranglerConfig), envFiles: [], remoteBindings: false, persist: { path: resolve(persistenceDirectory ?? resolve(directory, "d1")) } });
    db = platform.env.DB;
  } else {
    miniflare = new Miniflare(convertV4MiniflareOptions({ modules: true, script: "export default { fetch() { return new Response('local migration rehearsal'); } }", compatibilityDate: "2026-11-15", d1Databases: { DB: "goodluck-rehearsal" }, resourcePersistencePath: resolve(directory, "d1") }));
    db = await miniflare.getD1Database("DB");
  }
  const tables = Object.entries(snapshot.tables);
  const converted = convertedTables(snapshot);
  const existing = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'sqlite_%'").all();
  if (existing.results.length === 0) {
    await db.batch(baseline.split("--> statement-breakpoint").map((statement) => statement.trim()).filter(Boolean).map((statement) => db.prepare(statement)));
  }
  const verify = async () => {
    const mismatches = [];
    for (const [table] of tables) {
      const rows = (await db.prepare(`SELECT * FROM ${identifier(table)}`).all()).results;
      if (digest(rows) !== digest(converted[table])) mismatches.push(table);
    }
    return mismatches;
  };
  const counts = await db.batch(tables.map(([table]) => db.prepare(`SELECT count(*) AS count FROM ${identifier(table)}`)));
  const currentRows = counts.reduce((count, result) => count + result.results[0].count, 0);
  if (currentRows !== 0) {
    if ((await verify()).length) throw new Error("Refusing to overwrite a nonidentical existing local database");
  } else {
    const statements = [db.prepare("PRAGMA defer_foreign_keys=ON")];
    for (const [table] of tables) {
      const columns = snapshot.columns.filter((column) => column.table_name === table).map((column) => column.column_name);
      if (columns.length > 100) throw new Error("Table exceeds D1 bound-parameter limit");
      const query = `INSERT INTO ${identifier(table)} (${columns.map(identifier).join(",")}) VALUES (${columns.map(() => "?").join(",")})`;
      if (Buffer.byteLength(query) > 100_000) throw new Error("Insert exceeds D1 statement limit");
      for (const row of converted[table]) {
        if (Buffer.byteLength(JSON.stringify(row)) > 2_000_000) throw new Error("Source row exceeds D1 row limit");
        statements.push(db.prepare(query).bind(...columns.map((column) => row[column])));
      }
    }
    await db.batch(statements);
  }
  const mismatches = await verify();
  const foreignKeys = await db.prepare("PRAGMA foreign_key_check").all();
  const integrity = await db.prepare("PRAGMA quick_check").all();
  const rowCount = Object.values(converted).reduce((count, rows) => count + rows.length, 0);
  const report = { runtime: "workerd local D1", tables: tables.length, columns: snapshot.columns.length, rows: rowCount, allColumnDigestsMatch: mismatches.length === 0, mismatchedTables: mismatches, foreignKeyViolations: foreignKeys.results.length, quickCheck: integrity.results[0]?.quick_check, existingIdenticalRowsSkipped: currentRows, importedRows: currentRows === 0 ? rowCount : 0, sourceWrites: 0 };
  await writeFile(resolve(directory, "rehearsal-report.json"), JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(report));
  if (mismatches.length || foreignKeys.results.length || report.quickCheck !== "ok") process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ rehearsalFailed: true, errorType: error.name, errorCode: error.code ?? null }));
  process.exitCode = 1;
} finally {
  await miniflare?.dispose();
  await platform?.dispose();
}
