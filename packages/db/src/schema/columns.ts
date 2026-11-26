import { check, customType, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const utcNow = sql`(strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z')`;

export const utcTimestamp = customType<{ data: Date; driverData: string }>({
  dataType: () => "text",
  toDriver(value) {
    return value.toISOString().replace(/\.(\d{3})Z$/, ".$1000Z");
  },
  fromDriver: (value) => new Date(value),
});

function decimalToCents(value: string): number {
  const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(value.trim());
  if (!match) throw new TypeError("Money must be a finite decimal string");
  const [, sign, whole = "0", fraction = "", fractionOnly, exponent = "0"] = match;
  const decimals = fractionOnly ?? fraction;
  const digits = (whole + decimals).replace(/^0+/, "") || "0";
  if (digits === "0") return 0;
  const shift = BigInt(exponent) + BigInt(2) - BigInt(decimals.length);
  let cents: bigint;
  if (shift >= BigInt(0)) {
    if (BigInt(digits.length) + shift > BigInt(12)) throw new RangeError("Money exceeds numeric(12,2)");
    cents = BigInt(digits) * BigInt(10) ** shift;
  } else {
    if (-shift > BigInt(digits.length)) return 0;
    const divisor = BigInt(10) ** -shift;
    const magnitude = BigInt(digits);
    cents = magnitude / divisor + (magnitude % divisor * BigInt(2) >= divisor ? BigInt(1) : BigInt(0));
  }
  if (cents > BigInt(999999999999)) throw new RangeError("Money exceeds numeric(12,2)");
  return Number(sign === "-" ? -cents : cents);
}

function centsToDecimal(value: number): string {
  if (!Number.isSafeInteger(value) || Math.abs(value) > 999999999999) {
    throw new RangeError("Stored money must be integer cents within numeric(12,2)");
  }
  const cents = BigInt(value);
  const magnitude = cents < BigInt(0) ? -cents : cents;
  return `${cents < BigInt(0) ? "-" : ""}${magnitude / BigInt(100)}.${String(magnitude % BigInt(100)).padStart(2, "0")}`;
}

export const decimalMoney = customType<{ data: string; driverData: number }>({
  dataType: () => "integer",
  toDriver: decimalToCents,
  fromDriver: centsToDecimal,
});

export function columnChecks(table: string, columns: Record<string, AnySQLiteColumn>) {
  return Object.values(columns).flatMap((column) => {
    const name = `${table}_${column.name}`;
    if (column.enumValues?.length) {
      const values = column.enumValues.map((value) => sql.raw(`'${value.replaceAll("'", "''")}'`));
      return [check(`${name}_enum`, sql`${column} IN (${sql.join(values, sql`, `)})`)];
    }
    if (column.dataType === "boolean") {
      return [check(`${name}_boolean`, sql`${column} IN (0, 1)`)];
    }
    if (column.columnType === "SQLiteInteger") {
      return [check(`${name}_integer`, sql`typeof(${column}) = 'integer' AND ${column} BETWEEN -2147483648 AND 2147483647 OR ${column} IS NULL`)];
    }
    if (column.columnType === "SQLiteTextJson") {
      return [check(`${name}_json`, sql`${column} IS NULL OR json_valid(${column})`)];
    }
    return [];
  });
}

export function lengthCheck(name: string, column: AnySQLiteColumn, maximum: number) {
  return check(name, sql`length(${column}) <= ${sql.raw(String(maximum))}`);
}

export function moneyCheck(name: string, column: AnySQLiteColumn) {
  return check(name, sql`${column} IS NULL OR (typeof(${column}) = 'integer' AND ${column} BETWEEN -999999999999 AND 999999999999)`);
}

export function arrayCheck(name: string, column: AnySQLiteColumn) {
  return check(name, sql`${column} IS NULL OR (json_valid(${column}) AND json_type(${column}) = 'array')`);
}
