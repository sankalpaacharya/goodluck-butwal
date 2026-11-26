import { createHash } from "node:crypto";

export function rowDigest(rows) {
  const canonical = rows.map((row) => Object.fromEntries(Object.entries(row).sort(([left], [right]) => left.localeCompare(right))))
    .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export function convertValue(value, column) {
  if (value === null) return null;
  if (column.data_type === "boolean") {
    if (value !== "true" && value !== "false") throw new Error("Unexpected source boolean");
    return value === "true" ? 1 : 0;
  }
  if (column.data_type === "integer") {
    const integer = Number(value);
    if (!Number.isSafeInteger(integer) || integer < -2147483648 || integer > 2147483647) throw new Error("Source integer is out of range");
    return integer;
  }
  if (column.data_type === "numeric") {
    const match = /^(-?)(\d+)\.(\d{2})$/.exec(value);
    if (!match) throw new Error("Unexpected source money");
    const magnitude = BigInt(match[2]) * 100n + BigInt(match[3]);
    if (magnitude > 999999999999n) throw new Error("Source money is out of range");
    return Number(match[1] ? -magnitude : magnitude);
  }
  return value;
}

export function convertedTables(snapshot) {
  return Object.fromEntries(Object.entries(snapshot.tables).map(([table, data]) => {
    const columns = snapshot.columns.filter((column) => column.table_name === table);
    return [table, data.rows.map((row) => Object.fromEntries(columns.map((column) => [column.column_name, convertValue(row[column.column_name], column)])))];
  }));
}

export function sqlIdentifier(value) {
  if (!/^[a-z_][a-z0-9_]*$/.test(value)) throw new Error("Unexpected database identifier");
  return `"${value}"`;
}
