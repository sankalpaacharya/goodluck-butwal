import { readFile, writeFile } from "node:fs/promises";
import { convertedTables, sqlIdentifier } from "./snapshot-data.mjs";

const [snapshotFile, baselineFile, outputFile] = process.argv.slice(2);
if (!outputFile) throw new Error("Private snapshot, baseline and private output SQL paths are required");
const snapshot = JSON.parse(await readFile(snapshotFile, "utf8"));
const tables = convertedTables(snapshot);
const statements = ["PRAGMA defer_foreign_keys=ON;", await readFile(baselineFile, "utf8")];
const literal = (value) => {
  if (value === null) return "NULL";
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  if (typeof value !== "string" || value.includes("\0")) throw new Error("Unsupported SQL literal");
  return `'${value.replaceAll("'", "''")}'`;
};
let rowCount = 0;
for (const [table, rows] of Object.entries(tables)) {
  const columns = snapshot.columns.filter((column) => column.table_name === table).map((column) => column.column_name);
  for (const row of rows) {
    const statement = `INSERT INTO ${sqlIdentifier(table)} (${columns.map(sqlIdentifier).join(",")}) VALUES (${columns.map((column) => literal(row[column])).join(",")});`;
    if (Buffer.byteLength(statement) > 100_000) throw new Error("Serialized row exceeds D1 statement limit");
    statements.push(statement);
    rowCount++;
  }
}
const contents = statements.join("\n");
await writeFile(outputFile, contents, { mode: 0o600, flag: "wx" });
console.log(JSON.stringify({ tables: Object.keys(tables).length, rows: rowCount, bytes: Buffer.byteLength(contents), privateSqlSaved: true }));
