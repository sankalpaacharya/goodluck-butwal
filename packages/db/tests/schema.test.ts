import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { testPrepCourses } from "../src/schema/test-prep";

const migration = readFileSync(new URL("../migrations-d1/0000_initial.sql", import.meta.url), "utf8");

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(migration);
  return db;
}

test("baseline creates every table, column and foreign key", () => {
  using db = database();
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  assert.equal(tables.length, 33);
  let columns = 0;
  let foreignKeys = 0;
  let cascades = 0;
  for (const table of tables) {
    assert.equal(typeof table.name, "string");
    const tableColumns = db.prepare("SELECT * FROM pragma_table_info(?)").all(table.name);
    const references = db.prepare("SELECT * FROM pragma_foreign_key_list(?)").all(table.name);
    columns += tableColumns.length;
    foreignKeys += references.length;
    cascades += references.filter((key) => key.on_delete === "CASCADE").length;
    assert.ok(references.every((key) => key.on_update === "NO ACTION"));
    assert.ok(tableColumns.filter((column) => column.pk !== 0).every((column) => column.notnull === 1));
  }
  assert.equal(columns, 469);
  assert.equal(foreignKeys, 95);
  assert.equal(cascades, 11);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("auth values survive insertion, user deletion cascades only after office references clear", () => {
  using db = database();
  db.exec(`
    INSERT INTO users (id, name, email) VALUES ('user-1', 'Fixture', 'fixture@example.invalid');
    INSERT INTO offices (id, slug, code, name, country, timezone, created_by)
      VALUES ('office-1', 'fixture', 'np', 'Fixture', 'Nepal', 'Asia/Kathmandu', 'user-1');
    UPDATE users SET office_id = 'office-1' WHERE id = 'user-1';
    INSERT INTO accounts (id, account_id, provider_id, user_id, password)
      VALUES ('account-1', 'user-1', 'credential', 'user-1', 'fixture:hash:unchanged');
    INSERT INTO sessions (id, expires_at, token, user_id)
      VALUES ('session-1', '2027-01-01T00:00:00.000001Z', 'fixture-session-token', 'user-1');
  `);
  assert.equal(db.prepare("SELECT password FROM accounts").get()?.password, "fixture:hash:unchanged");
  assert.throws(() => db.exec("DELETE FROM users WHERE id = 'user-1'"), /FOREIGN KEY/);
  db.exec("UPDATE offices SET created_by = NULL; DELETE FROM users WHERE id = 'user-1'");
  assert.equal(db.prepare("SELECT count(*) AS count FROM accounts").get()?.count, 0);
  assert.equal(db.prepare("SELECT count(*) AS count FROM sessions").get()?.count, 0);
  assert.equal(db.prepare("SELECT count(*) AS count FROM offices").get()?.count, 1);
});

test("event registrations enforce the lower-email unique index and cascade", () => {
  using db = database();
  db.exec(`
    INSERT INTO events (id, slug, title, event_type, starts_at)
      VALUES ('event-1', 'fixture', 'Fixture', 'seminar', '2027-01-01T00:00:00.000000Z');
    INSERT INTO event_registrations (id, event_id, full_name, email)
      VALUES ('registration-1', 'event-1', 'Fixture', 'Case@example.invalid');
  `);
  assert.throws(() => db.exec(`INSERT INTO event_registrations (id, event_id, full_name, email)
    VALUES ('registration-2', 'event-1', 'Fixture', 'case@example.invalid')`), /UNIQUE/);
  db.exec("DELETE FROM events WHERE id = 'event-1'");
  assert.equal(db.prepare("SELECT count(*) AS count FROM event_registrations").get()?.count, 0);
});

test("stored money orders and compares numerically and rejects fractional cents or overflow", () => {
  using db = database();
  const insert = db.prepare("INSERT INTO test_prep_courses (id, slug, name, test_type, default_fee) VALUES (?, ?, 'Fixture', 'ielts', ?)");
  for (const value of ["10", "2", "-10", "-2", "0.005", "9999999999.99"]) {
    insert.run(value, value, testPrepCourses.defaultFee.mapToDriverValue(value));
  }
  assert.deepEqual(db.prepare("SELECT id FROM test_prep_courses ORDER BY default_fee").all().map((row) => row.id), [
    "-10", "-2", "0.005", "2", "10", "9999999999.99",
  ]);
  assert.equal(db.prepare("SELECT count(*) AS count FROM test_prep_courses WHERE default_fee > ?").get(
    testPrepCourses.defaultFee.mapToDriverValue("2"),
  )?.count, 2);
  assert.throws(() => insert.run("fraction", "fraction", 1.5), /CHECK/);
  assert.throws(() => insert.run("overflow", "overflow", 1000000000000), /CHECK/);
});

test("enum, length, boolean and integer checks enforce SQL writes", () => {
  using db = database();
  assert.throws(() => db.exec("INSERT INTO users (id, name, email, role) VALUES ('u', 'Fixture', 'fixture@example.invalid', 'super_admin')"), /CHECK/);
  assert.throws(() => db.exec("INSERT INTO users (id, name, email, is_active) VALUES ('u', 'Fixture', 'fixture@example.invalid', 2)"), /CHECK/);
  assert.throws(() => db.prepare("INSERT INTO settings (key) VALUES (?)").run("x".repeat(81)), /CHECK/);
  assert.throws(() => db.exec("INSERT INTO post_categories (id, slug, name, sort_order) VALUES ('c', 'c', 'Fixture', 1.5)"), /CHECK/);
  assert.throws(() => db.exec("INSERT INTO post_categories (id, slug, name, sort_order) VALUES ('c', 'c', 'Fixture', 2147483648)"), /CHECK/);
});

test("JSON null, SQL NULL and empty arrays remain distinct in storage", () => {
  using db = database();
  db.exec(`
    INSERT INTO settings (key, value) VALUES ('sql-null', NULL), ('json-null', 'null'), ('empty-array', '[]');
    INSERT INTO team_members (id, slug, full_name, qualifications) VALUES ('t1', 't1', 'Fixture', '[]');
  `);
  assert.equal(db.prepare("SELECT value FROM settings WHERE key = 'sql-null'").get()?.value, null);
  assert.equal(db.prepare("SELECT value FROM settings WHERE key = 'json-null'").get()?.value, "null");
  assert.equal(db.prepare("SELECT qualifications FROM team_members").get()?.qualifications, "[]");
  assert.throws(() => db.exec("INSERT INTO settings (key, value) VALUES ('invalid', '{')"), /CHECK/);
  assert.throws(() => db.exec("UPDATE team_members SET qualifications = '{}'"), /CHECK/);
});

test("timestamp defaults use six UTC fractional digits and imports retain microseconds", () => {
  using db = database();
  db.exec("INSERT INTO users (id, name, email) VALUES ('u', 'Fixture', 'fixture@example.invalid')");
  const created = db.prepare("SELECT created_at FROM users").get()?.created_at;
  assert.equal(typeof created, "string");
  assert.match(String(created), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
  const source = "2026-11-15T01:02:03.123456Z";
  db.prepare("UPDATE users SET created_at = ?").run(source);
  assert.equal(db.prepare("SELECT created_at FROM users").get()?.created_at, source);
});

test("seat constraint and course-batch-registration deletion chain remain enforced", () => {
  using db = database();
  db.exec(`
    INSERT INTO test_prep_courses (id, slug, name, test_type) VALUES ('course', 'course', 'Fixture', 'ielts');
    INSERT INTO test_prep_batches (id, course_id, batch_name, start_date, total_seats, seats_taken)
      VALUES ('batch', 'course', 'Fixture', '2027-01-01', 2, 2);
    INSERT INTO test_prep_registrations (id, batch_id, full_name, email)
      VALUES ('registration', 'batch', 'Fixture', 'fixture@example.invalid');
  `);
  assert.throws(() => db.exec("UPDATE test_prep_batches SET seats_taken = 3"), /CHECK/);
  db.exec("DELETE FROM test_prep_courses WHERE id = 'course'");
  assert.equal(db.prepare("SELECT count(*) AS count FROM test_prep_batches").get()?.count, 0);
  assert.equal(db.prepare("SELECT count(*) AS count FROM test_prep_registrations").get()?.count, 0);
});

test("media static-path uniqueness allows multiple NULL values", () => {
  using db = database();
  db.exec(`
    INSERT INTO media_assets (id, kind, type, static_path) VALUES
      ('m1', 'cloudinary', 'image', NULL), ('m2', 'cloudinary', 'image', NULL),
      ('m3', 'static', 'image', '/fixture.webp');
  `);
  assert.throws(() => db.exec("INSERT INTO media_assets (id, kind, type, static_path) VALUES ('m4', 'static', 'image', '/fixture.webp')"), /UNIQUE/);
});
