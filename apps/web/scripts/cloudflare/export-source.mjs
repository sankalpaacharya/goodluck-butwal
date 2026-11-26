import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, chmod } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

const require = createRequire(new URL("../../../../packages/db/package.json", import.meta.url));
const { neon } = require("@neondatabase/serverless");
const [envFile, inventoryFile, outputDirectory] = process.argv.slice(2);
if (!envFile || !inventoryFile || !outputDirectory) {
  throw new Error("Usage: export-source.mjs private.env schema-inventory.json private-output-directory");
}

const identifier = (value) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(value)) throw new Error("Unexpected database identifier");
  return `"${value}"`;
};
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const canonicalRows = (rows) => rows.map((row) => Object.fromEntries(
  Object.entries(row).sort(([left], [right]) => left.localeCompare(right)),
)).sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));

try {
  const env = parseEnv(await readFile(resolve(envFile), "utf8"));
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const expected = JSON.parse(await readFile(resolve(inventoryFile), "utf8"));
  if (expected.tables.length !== 33 || expected.columns.length !== 469) {
    throw new Error("Unexpected Goodluck schema inventory");
  }
  const sql = neon(env.DATABASE_URL);
  const metadataQueries = [
    sql.query("SELECT table_name,column_name,ordinal_position,data_type,udt_name,is_nullable,column_default,character_maximum_length,numeric_precision,numeric_scale FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position"),
    sql.query("SELECT c.relname AS table_name,con.conname AS name,con.contype AS type,pg_get_constraintdef(con.oid,true) AS definition FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY c.relname,con.conname"),
    sql.query("SELECT tablename AS table_name,indexname AS name,indexdef AS definition FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname"),
    sql.query("SELECT t.typname AS name,e.enumlabel AS value,e.enumsortorder AS position FROM pg_type t JOIN pg_enum e ON e.enumtypid=t.oid JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' ORDER BY t.typname,e.enumsortorder"),
    sql.query("SELECT count(*)::text AS office_count,count(*) FILTER(WHERE code IN ('au','np','ph'))::text AS matching_codes FROM offices"),
    sql.query("SELECT count(*)::text AS brand_rows FROM ui_strings WHERE value ILIKE '%Goodluck%'"),
  ];
  const tableQueries = expected.tables.map((table) => {
    const columns = expected.columns.filter((column) => column.table_name === table);
    const expressions = columns.map((column) => {
      const name = identifier(column.column_name);
      if (column.data_type === "timestamp with time zone") {
        return `CASE WHEN ${name} IS NULL THEN NULL WHEN isfinite(${name}) THEN to_char(${name} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') ELSE ${name}::text END AS ${name}`;
      }
      if (column.data_type === "ARRAY") return `array_to_json(${name})::text AS ${name}`;
      return `${name}::text AS ${name}`;
    });
    return sql.query(`SELECT ${expressions.join(",")} FROM public.${identifier(table)}`);
  });
  const arrayQueries = expected.columns.filter((column) => column.data_type === "ARRAY").map((column) => {
    const name = identifier(column.column_name);
    return sql.query(`SELECT count(*)::text AS incompatible FROM public.${identifier(column.table_name)} WHERE ${name} IS NOT NULL AND cardinality(${name}) > 0 AND (array_ndims(${name}) <> 1 OR array_lower(${name},1) <> 1)`);
  });
  const results = await sql.transaction([...metadataQueries, ...tableQueries, ...arrayQueries], {
    isolationLevel: "RepeatableRead",
    readOnly: true,
  });
  const [columns, constraints, indexes, enums, offices, branding] = results;
  const actualNames = [...new Set(columns.map((column) => column.table_name))].sort();
  if (JSON.stringify(actualNames) !== JSON.stringify([...expected.tables].sort()) || columns.length !== 469) {
    throw new Error("Source schema drift: table or column count differs");
  }
  const expectedNames = expected.columns.map((column) => `${column.table_name}.${column.column_name}`).sort();
  if (JSON.stringify(columns.map((column) => `${column.table_name}.${column.column_name}`).sort()) !== JSON.stringify(expectedNames)) {
    throw new Error("Source schema drift: column names differ");
  }
  if (offices[0]?.office_count !== "3" || offices[0]?.matching_codes !== "3" || Number(branding[0]?.brand_rows) < 1) {
    throw new Error("Goodluck source identity check failed");
  }
  if (results.slice(metadataQueries.length + tableQueries.length).some((rows) => rows[0]?.incompatible !== "0")) {
    throw new Error("Source arrays have unsupported dimensions or lower bounds");
  }
  const tables = Object.fromEntries(expected.tables.map((table, index) => {
    const rows = canonicalRows(results[metadataQueries.length + index]);
    for (const column of expected.columns.filter((column) => column.table_name === table)) {
      if (column.data_type === "timestamp with time zone" && rows.some((row) => row[column.column_name] !== null && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(row[column.column_name]))) {
        throw new Error("Source timestamp is outside the supported finite UTC range");
      }
      if (column.data_type === "numeric" && rows.some((row) => row[column.column_name] !== null && !/^-?\d+\.\d{2}$/.test(row[column.column_name]))) {
        throw new Error("Source money is not a finite scale-two decimal");
      }
    }
    return [table, { rows, sha256: digest(rows) }];
  }));
  const snapshot = { format: 1, exportedAt: new Date().toISOString(), columns, constraints, indexes, enums, tables };
  const directory = resolve(outputDirectory);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);
  const file = resolve(directory, "postgres-snapshot.json");
  await writeFile(file, JSON.stringify(snapshot), { mode: 0o600, flag: "wx" });
  console.log(JSON.stringify({ snapshotSaved: true, tables: expected.tables.length, columns: columns.length, rows: Object.values(tables).reduce((sum, table) => sum + table.rows.length, 0), foreignKeys: constraints.filter((constraint) => constraint.type === "f").length, arrayBoundsCompatible: true, finiteTimestampsAndMoney: true }));
} catch (error) {
  console.error(JSON.stringify({ exportFailed: true, errorType: error.name, errorCode: error.code ?? null }));
  process.exitCode = 1;
}
