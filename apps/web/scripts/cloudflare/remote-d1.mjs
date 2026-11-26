import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { convertedTables, rowDigest, sqlIdentifier } from "./snapshot-data.mjs";

try {
  const [mode, snapshotFile, baselineFile, configFile, outputDirectory] = process.argv.slice(2);
  if (!["import", "verify"].includes(mode) || !outputDirectory) throw new Error("Mode import/verify, private snapshot, baseline, Wrangler config and private output directory are required");
  const config = JSON.parse(await readFile(configFile, "utf8"));
  if (config.account_id !== "7877c8475bde5e0ffbcbac50140677d3" || config.name !== "goodluck" || config.d1_databases?.[0]?.database_name !== "goodluck") throw new Error("Unexpected migration target");
  const databaseId = config.d1_databases[0].database_id;
  const credentials = JSON.parse(execFileSync(process.execPath, [resolve("apps/web/node_modules/wrangler/bin/wrangler.js"), "auth", "token", "--json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
  const headers = { Authorization: `Bearer ${credentials.token}`, "Content-Type": "application/json" };
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${config.account_id}/d1/database/${databaseId}`;
  const snapshot = JSON.parse(await readFile(snapshotFile, "utf8"));
  const expected = convertedTables(snapshot);
  const query = async (body, stage) => {
    const response = await fetch(`${endpoint}/query`, { method: "POST", headers, body: JSON.stringify(body) });
    const data = await response.json();
    if (!response.ok || !data.success) {
      await writeFile(resolve(outputDirectory, `${stage}-response.json`), JSON.stringify(data), { mode: 0o600 });
      console.log(JSON.stringify({ stage, status: response.status, errorCodes: data.errors?.map((error) => error.code), privateResponseSaved: true }));
      throw new Error("Destination query failed");
    }
    return data.result;
  };
  const metadataResponse = await fetch(endpoint, { headers });
  const metadata = await metadataResponse.json();
  if (/product\s*studio/i.test(JSON.stringify(metadata))) {
    console.log(JSON.stringify({ excludedResourceEncountered: true, stopMigration: true }));
    process.exit(2);
  }
  if (!metadata.success || metadata.result.name !== "goodluck" || metadata.result.uuid !== databaseId) throw new Error("Destination identity could not be verified");
  const tableResults = await query({ sql: "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'sqlite_%'" }, "tables");
  const tables = tableResults[0].results.map((row) => row.name).filter((name) => name !== "d1_migrations");
  if (tables.some((table) => !Object.hasOwn(expected, table))) throw new Error("Destination contains an unexpected table");
  const getMismatches = async () => {
    const mismatches = [];
    let rows = 0;
    for (const [table, expectedRows] of Object.entries(expected)) {
      const result = await query({ sql: `SELECT * FROM ${sqlIdentifier(table)}` }, "verify");
      const actualRows = result[0].results;
      rows += actualRows.length;
      if (rowDigest(actualRows) !== rowDigest(expectedRows)) mismatches.push(table);
    }
    return { mismatches, rows };
  };
  let existingRows = 0;
  if (tables.length) {
    const counts = await query({ batch: tables.map((table) => ({ sql: `SELECT count(*) AS n FROM ${sqlIdentifier(table)}` })) }, "counts");
    existingRows = counts.reduce((count, result) => count + result.results[0].n, 0);
  }
  if (mode === "import" && existingRows === 0) {
    const baseline = (await readFile(baselineFile, "utf8")).split("--> statement-breakpoint").map((statement) => statement.trim()).filter(Boolean)
      .map((statement) => statement.replace(/^CREATE TABLE /, "CREATE TABLE IF NOT EXISTS ").replace(/^CREATE (UNIQUE )?INDEX /, (_, unique = "") => `CREATE ${unique}INDEX IF NOT EXISTS `));
    const batch = [{ sql: "PRAGMA defer_foreign_keys=ON" }, ...baseline.map((sql) => ({ sql }))];
    for (const [table, rows] of Object.entries(expected)) {
      const columns = snapshot.columns.filter((column) => column.table_name === table).map((column) => column.column_name);
      const sql = `INSERT INTO ${sqlIdentifier(table)} (${columns.map(sqlIdentifier).join(",")}) VALUES (${columns.map(() => "?").join(",")})`;
      if (columns.length > 100 || Buffer.byteLength(sql) > 100_000) throw new Error("Destination statement exceeds supported limits");
      batch.push(...rows.map((row) => ({ sql, params: columns.map((column) => row[column]) })));
    }
    await query({ batch }, "import");
  }
  const { mismatches, rows } = await getMismatches();
  const foreign = await query({ sql: "PRAGMA foreign_key_check" }, "foreign-keys");
  const quick = await query({ sql: "PRAGMA quick_check" }, "integrity");
  let baselineRecorded = false;
  if (mode === "import" && !mismatches.length && !foreign[0].results.length && quick[0].results[0].quick_check === "ok") {
    const baselineName = basename(baselineFile);
    if (baselineName !== "0000_initial.sql") throw new Error("Unexpected baseline migration");
    await query({ batch: [
      { sql: "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)" },
      { sql: "INSERT INTO d1_migrations (name) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM d1_migrations WHERE name = ?)", params: [baselineName, baselineName] },
    ] }, "migration-history");
    const history = await query({ sql: "SELECT name FROM d1_migrations ORDER BY id" }, "migration-history-check");
    baselineRecorded = history[0].results.some((row) => row.name === baselineName);
    if (!baselineRecorded) throw new Error("Baseline migration history is missing");
  }
  const report = { databaseId, accountId: config.account_id, tables: Object.keys(expected).length, columns: snapshot.columns.length, rows, allColumnDigestsMatch: mismatches.length === 0, mismatchedTables: mismatches, foreignKeyViolations: foreign[0].results.length, quickCheck: quick[0].results[0].quick_check, existingRowsSkipped: existingRows, importedRows: mode === "import" && existingRows === 0 ? rows : 0, baselineRecorded };
  await writeFile(resolve(outputDirectory, "remote-d1-report.json"), JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(report));
  if (mismatches.length || report.foreignKeyViolations || report.quickCheck !== "ok") process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ remoteDatabaseFailed: true, errorType: error.name, errorCode: error.code ?? null }));
  process.exitCode = 1;
}
