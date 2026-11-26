import assert from "node:assert/strict";
import { test } from "node:test";
import { sqliteTable } from "drizzle-orm/sqlite-core";
import { decimalMoney, utcTimestamp } from "../src/schema/columns";

const columns = sqliteTable("conversion_test", {
  money: decimalMoney("money"),
  timestamp: utcTimestamp("timestamp"),
});

test("money rounds exact decimal halves away from zero", () => {
  for (const [input, cents] of [
    ["1.005", 101], ["-1.005", -101], ["0.0049", 0], ["-0.0049", 0],
    ["1.004999999999999999999", 100], ["-1.004999999999999999999", -100],
    ["+001.50", 150], [".5", 50], ["1.", 100], ["-0", 0],
  ] satisfies [string, number][]) {
    assert.equal(columns.money.mapToDriverValue(input), cents, input);
  }
});

test("money handles scientific notation without floating-point rounding", () => {
  for (const [input, cents] of [
    ["1005e-3", 101], ["-1005e-3", -101], ["5e-3", 1], ["5e-4", 0],
    ["1.2345E+3", 123450], ["1e-99999999999999999999", 0],
    ["0e999999999999999999999", 0],
  ] satisfies [string, number][]) {
    assert.equal(columns.money.mapToDriverValue(input), cents, input);
  }
});

test("money preserves both numeric(12,2) bounds and rejects rounded overflow", () => {
  for (const sign of ["", "-"]) {
    const cents = sign === "-" ? -999999999999 : 999999999999;
    assert.equal(columns.money.mapToDriverValue(`${sign}9999999999.994`), cents);
    assert.equal(columns.money.mapFromDriverValue(cents), `${sign}9999999999.99`);
    assert.throws(() => columns.money.mapToDriverValue(`${sign}9999999999.995`), RangeError);
    assert.throws(() => columns.money.mapToDriverValue(`${sign}1e100000000000000`), RangeError);
  }
});

test("money rejects nonfinite or malformed input and invalid stored cents", () => {
  for (const value of ["NaN", "Infinity", "-Infinity", "", "1,000", "1.2.3", "1e", "--1"]) {
    assert.throws(() => columns.money.mapToDriverValue(value), TypeError, value);
  }
  for (const value of [NaN, Infinity, 1.5, 1000000000000, -1000000000000]) {
    assert.throws(() => columns.money.mapFromDriverValue(value), RangeError);
  }
});

test("integer cents preserve numeric ordering and return two decimal places", () => {
  const values = ["10", "2", "-10", "-2", "0", "0.01"];
  const sorted = values.map((value) => columns.money.mapToDriverValue(value)).sort((a, b) => a - b);
  assert.deepEqual(sorted.map((value) => columns.money.mapFromDriverValue(value)), [
    "-10.00", "-2.00", "0.00", "0.01", "2.00", "10.00",
  ]);
});

test("timestamp writes normalize timezone and six fractional digits", () => {
  assert.equal(
    columns.timestamp.mapToDriverValue(new Date("2026-11-15T05:45:00.123+05:45")),
    "2026-11-15T00:00:00.123000Z",
  );
  assert.throws(() => columns.timestamp.mapToDriverValue(new Date("invalid")), RangeError);
});

test("timestamp reads preserve the existing Date millisecond interface", () => {
  const stored = "2026-11-15T00:00:00.123456Z";
  assert.equal(columns.timestamp.mapFromDriverValue(stored).toISOString(), "2026-11-15T00:00:00.123Z");
});
