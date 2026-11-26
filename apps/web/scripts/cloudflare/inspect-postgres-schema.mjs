import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { is, SQL } from "drizzle-orm";
import { getTableConfig, PgTable, PgDialect, isPgEnum } from "drizzle-orm/pg-core";

const [schemaFile, outputFile] = process.argv.slice(2);
if (!schemaFile || !outputFile) throw new Error("Original PostgreSQL schema module and output paths are required");
const schema = await import(pathToFileURL(resolve(schemaFile)).href);
const dialect = new PgDialect();
const render = (value) => is(value, SQL) ? dialect.sqlToQuery(value).sql : value;
const tables = Object.values(schema).filter((value) => is(value, PgTable)).map((table) => {
  const config = getTableConfig(table);
  return {
    name: config.name,
    columns: config.columns.map((column) => ({
      name: column.name, type: column.getSQLType(), notNull: column.notNull,
      primary: column.primary, unique: column.isUnique,
      default: render(column.default), defaultIsSQL: is(column.default, SQL),
    })),
    foreignKeys: config.foreignKeys.map((foreign) => {
      const reference = foreign.reference();
      return { columns: reference.columns.map((column) => column.name), foreignTable: getTableConfig(reference.foreignTable).name, foreignColumns: reference.foreignColumns.map((column) => column.name), onDelete: foreign.onDelete, onUpdate: foreign.onUpdate };
    }),
    indexes: config.indexes.map((index) => ({ name: index.config.name, unique: index.config.unique, columns: index.config.columns.map((column) => is(column, SQL) ? render(column) : { name: column.name, config: column.indexConfig }) })),
    checks: config.checks.map((check) => ({ name: check.name, definition: render(check.value) })),
    primaryKeys: config.primaryKeys.map((primary) => primary.columns.map((column) => column.name)),
    uniqueConstraints: config.uniqueConstraints.map((unique) => ({ name: unique.name, columns: unique.columns.map((column) => column.name) })),
  };
});
const enums = Object.values(schema).filter(isPgEnum).map((value) => ({ name: value.enumName, values: value.enumValues }));
await writeFile(outputFile, JSON.stringify({ tables, enums }), { mode: 0o600 });
console.log(JSON.stringify({ tables: tables.length, columns: tables.reduce((count, table) => count + table.columns.length, 0), enums: enums.length }));
