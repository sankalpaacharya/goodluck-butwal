import { readFile, writeFile } from "node:fs/promises";

const [expectedFile, snapshotFile, reportFile] = process.argv.slice(2);
if (!expectedFile || !snapshotFile || !reportFile) throw new Error("Expected schema, snapshot and report paths are required");
const expected = JSON.parse(await readFile(expectedFile, "utf8"));
const actual = JSON.parse(await readFile(snapshotFile, "utf8"));
const mismatches = [];
const compare = (name, left, right) => {
  if (JSON.stringify(left) !== JSON.stringify(right)) mismatches.push(name);
};
const sorted = (values) => [...values].sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
const expression = (value) => {
  const literals = [];
  return String(value).replace(/'(?:''|[^'])*'/g, (literal) => `LITERAL${literals.push(literal) - 1}TOKEN`)
    .toLowerCase().replaceAll('"', "")
    .replace(/\b[a-z_][a-z0-9_]*\./g, "")
    .replace(/::(?:character varying|[a-z_][a-z0-9_]*)(?:\[\])?/g, "")
    .replace(/[\s()]/g, "")
    .replace(/literal(\d+)token/g, (_, index) => literals[Number(index)]);
};
const actualType = (column) => {
  switch (column.data_type) {
    case "character varying": return `varchar(${column.character_maximum_length})`;
    case "character": return `char(${column.character_maximum_length})`;
    case "numeric": return `numeric(${column.numeric_precision}, ${column.numeric_scale})`;
    case "USER-DEFINED": return column.udt_name;
    case "ARRAY": return column.udt_name === "_int4" ? "integer[]" : `${column.udt_name.slice(1)}[]`;
    case "time without time zone": return "time";
    default: return column.data_type;
  }
};
const defaultValue = (value) => value === undefined || value === null ? null : expression(value);
compare("tables", sorted(expected.tables.map((table) => table.name)), sorted(Object.keys(actual.tables)));
for (const table of expected.tables) {
  const columns = actual.columns.filter((column) => column.table_name === table.name);
  const constraints = actual.constraints.filter((constraint) => constraint.table_name === table.name);
  compare(`${table.name}.columns`, sorted(table.columns.map((column) => column.name)), sorted(columns.map((column) => column.column_name)));
  for (const column of table.columns) {
    const source = columns.find((candidate) => candidate.column_name === column.name);
    if (!source) continue;
    compare(`${table.name}.${column.name}.type`, column.type, actualType(source));
    compare(`${table.name}.${column.name}.nullable`, column.notNull, source.is_nullable === "NO");
    const expectedDefault = typeof column.default === "string" && !column.defaultIsSQL ? `'${column.default.replaceAll("'", "''")}'` : column.default;
    compare(`${table.name}.${column.name}.default`, defaultValue(expectedDefault), defaultValue(source.column_default));
    compare(`${table.name}.${column.name}.unique`, column.unique, constraints.some((constraint) => constraint.type === "u" && expression(constraint.definition) === `unique${column.name}`));
  }
  const expectedPrimary = [...table.columns.filter((column) => column.primary).map((column) => column.name), ...table.primaryKeys.flat()];
  const sourcePrimary = constraints.find((constraint) => constraint.type === "p")?.definition.match(/PRIMARY KEY \(([^)]+)\)/)?.[1].replaceAll('"', "").split(/,\s*/) ?? [];
  compare(`${table.name}.primaryKey`, expectedPrimary, sourcePrimary);
  const expectedForeign = table.foreignKeys.map((foreign) => ({ columns: foreign.columns, table: foreign.foreignTable, references: foreign.foreignColumns, onDelete: foreign.onDelete ?? "no action", onUpdate: foreign.onUpdate ?? "no action" }));
  const sourceForeign = constraints.filter((constraint) => constraint.type === "f").map((constraint) => {
    const match = /FOREIGN KEY \(([^)]+)\) REFERENCES ([^( ]+)\(([^)]+)\)(.*)/.exec(constraint.definition);
    if (!match) throw new Error("Unrecognized source foreign key definition");
    return { columns: match[1].replaceAll('"', "").split(/,\s*/), table: match[2].replace(/^public\./, "").replaceAll('"', ""), references: match[3].replaceAll('"', "").split(/,\s*/), onDelete: /ON DELETE (CASCADE|RESTRICT|SET NULL|SET DEFAULT|NO ACTION)/.exec(match[4])?.[1].toLowerCase() ?? "no action", onUpdate: /ON UPDATE (CASCADE|RESTRICT|SET NULL|SET DEFAULT|NO ACTION)/.exec(match[4])?.[1].toLowerCase() ?? "no action" };
  });
  compare(`${table.name}.foreignKeys`, sorted(expectedForeign), sorted(sourceForeign));
  for (const index of table.indexes) {
    const source = actual.indexes.find((candidate) => candidate.table_name === table.name && candidate.name === index.name);
    if (!source) { mismatches.push(`${table.name}.${index.name}.missingIndex`); continue; }
    compare(`${table.name}.${index.name}.unique`, index.unique, source.definition.startsWith("CREATE UNIQUE INDEX"));
    const sourceColumns = source.definition.match(/ USING btree \((.*)\)$/)?.[1];
    const expectedColumns = index.columns.map((column) => typeof column === "string" ? column : `${column.name}${column.config.order === "desc" ? " DESC" : ""}${column.config.nulls === "first" ? " NULLS FIRST" : column.config.order === "desc" ? " NULLS LAST" : ""}`);
    compare(`${table.name}.${index.name}.columns`, expression(expectedColumns.join(",")), expression(sourceColumns));
  }
  const sourceChecks = constraints.filter((constraint) => constraint.type === "c");
  compare(`${table.name}.checkCount`, table.checks.length, sourceChecks.length);
  for (const check of table.checks) {
    const source = sourceChecks.find((candidate) => candidate.name === check.name);
    compare(`${table.name}.${check.name}.definition`, expression(check.definition), expression(source?.definition.replace(/^CHECK\s*/, "")));
  }
}
const sourceEnums = Object.entries(Object.groupBy(actual.enums, (entry) => entry.name)).map(([name, entries]) => ({ name, values: entries.map((entry) => entry.value) }));
compare("enums", sorted(expected.enums), sorted(sourceEnums));
const expectedIndexes = expected.tables.reduce((count, table) => count + table.indexes.length + 1 + table.columns.filter((column) => column.unique).length + table.uniqueConstraints.length, 0);
compare("indexCount", expectedIndexes, actual.indexes.length);
const report = { schemaMatches: mismatches.length === 0, tables: expected.tables.length, columns: actual.columns.length, foreignKeys: actual.constraints.filter((constraint) => constraint.type === "f").length, enums: expected.enums.length, mismatches };
await writeFile(reportFile, JSON.stringify(report, null, 2), { mode: 0o600 });
console.log(JSON.stringify(report));
if (mismatches.length) process.exitCode = 1;
