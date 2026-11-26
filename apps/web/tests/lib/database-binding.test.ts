import { beforeEach, expect, test, vi } from "vitest";
import { integer, sqliteTable } from "drizzle-orm/sqlite-core";
import type { DatabaseBinding, DatabaseResult, DatabaseStatement } from "@goodluck/db";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { db } from "@/lib/database";

const scope = vi.hoisted(() => {
  let binding: DatabaseBinding | undefined;
  let asynchronous: Promise<{ env: { DB: DatabaseBinding } }> | undefined;
  let synchronous = true;
  return {
    set(next: DatabaseBinding) { binding = next; synchronous = true; },
    cold(pending: Promise<{ env: { DB: DatabaseBinding } }>) {
      synchronous = false;
      asynchronous = pending;
    },
    get() {
      if (!synchronous || !binding) throw new Error("No request context");
      return binding;
    },
    async getAsync() {
      return asynchronous ?? { env: { DB: this.get() } };
    },
  };
});

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: vi.fn((options?: { async?: boolean }) => {
    return options?.async ? scope.getAsync() : { env: { DB: scope.get() } };
  }),
}));

const fixture = sqliteTable("binding_fixture", { value: integer("value").notNull() });

function result<T>(results: T[]): DatabaseResult<T> {
  return {
    success: true,
    results,
    meta: { duration: 0, size_after: 0, rows_read: results.length, rows_written: 0, last_row_id: 0, changed_db: false, changes: 0 },
  };
}

class FixtureStatement implements DatabaseStatement {
  values: unknown[] = [];

  constructor(readonly query: string) {}

  bind(...values: unknown[]) {
    this.values = values;
    return this;
  }

  async first<T = Record<string, unknown>>(): Promise<T | null> { return null; }
  async all<T = Record<string, unknown>>() { return result<T>([]); }
  async run<T = Record<string, unknown>>() { return result<T>([]); }

  raw<T = unknown[]>(options: { columnNames: true }): Promise<[string[], ...T[]]>;
  raw<T = unknown[]>(options?: { columnNames?: false }): Promise<T[]>;
  async raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[] | [string[], ...T[]]> {
    return options?.columnNames ? [[]] : [];
  }
}

class FixtureBinding implements DatabaseBinding {
  readonly statements: FixtureStatement[] = [];

  constructor(private readonly value: number) {}

  prepare(query: string) {
    const statement = new FixtureStatement(query);
    vi.spyOn(statement, "raw").mockResolvedValue([[this.value]]);
    this.statements.push(statement);
    return statement;
  }

  async batch<T = unknown>(statements: DatabaseStatement[]) {
    return statements.map(() => result<T>([]));
  }

  async exec() { return { count: 0, duration: 0 }; }
  async dump() { return new ArrayBuffer(0); }
  withSession() {
    return {
      prepare: (query: string) => this.prepare(query),
      batch: <T = unknown>(statements: DatabaseStatement[]) => this.batch<T>(statements),
      getBookmark: () => null,
    };
  }
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("preparing a query does not require a Cloudflare request context", () => {
  db.select().from(fixture).prepare();
  expect(getCloudflareContext).not.toHaveBeenCalled();
});

test("the same prepared query uses each request's own database binding", async () => {
  const first = new FixtureBinding(1);
  const second = new FixtureBinding(2);
  const query = db.select().from(fixture).prepare();

  scope.set(first);
  expect(await query.all()).toEqual([{ value: 1 }]);
  scope.set(second);
  expect(await query.all()).toEqual([{ value: 2 }]);

  expect(first.statements).toHaveLength(1);
  expect(second.statements).toHaveLength(1);
  expect(getCloudflareContext).toHaveBeenCalledWith();
});

test("returning queries preserve bound parameters and Drizzle result mapping", async () => {
  const binding = new FixtureBinding(7);
  scope.set(binding);

  expect(await db.insert(fixture).values({ value: 7 }).returning()).toEqual([{ value: 7 }]);
  expect(binding.statements[0].query).toContain("returning");
  expect(binding.statements[0].values).toEqual([7]);
});

test("batch statements are materialized against one current request binding", async () => {
  const previous = new FixtureBinding(1);
  scope.set(previous);
  const insert = db.insert(fixture).values({ value: 7 });
  const select = db.select().from(fixture);
  const current = new FixtureBinding(7);
  const batch = vi.spyOn(current, "batch").mockResolvedValue([result([]), result([{ value: 7 }])]);
  scope.set(current);

  const responses = await db.batch([insert, select]);

  expect(responses[1]).toEqual([{ value: 7 }]);
  expect(previous.statements).toHaveLength(0);
  expect(current.statements).toHaveLength(2);
  expect(batch).toHaveBeenCalledWith(current.statements);
  expect(current.statements[0].values).toEqual([7]);
  expect(getCloudflareContext).toHaveBeenCalledTimes(1);
});

test("parallel cold SSG queries initialize one context and release it after completion", async () => {
  const first = new FixtureBinding(1);
  const pending = Promise.withResolvers<{ env: { DB: DatabaseBinding } }>();
  scope.cold(pending.promise);
  const query = db.select().from(fixture).prepare();
  const responses = Promise.all([query.all(), query.all(), query.all()]);
  const asyncCalls = () => vi.mocked(getCloudflareContext).mock.calls.filter(([options]) => options?.async);

  expect(asyncCalls()).toHaveLength(1);
  pending.resolve({ env: { DB: first } });
  expect(await responses).toEqual([[{ value: 1 }], [{ value: 1 }], [{ value: 1 }]]);

  scope.cold(Promise.resolve({ env: { DB: new FixtureBinding(2) } }));
  expect(await query.all()).toEqual([{ value: 2 }]);
  expect(asyncCalls()).toHaveLength(2);
});

test("a live Worker context takes priority over an unfinished SSG initialization", async () => {
  const pending = Promise.withResolvers<{ env: { DB: DatabaseBinding } }>();
  scope.cold(pending.promise);
  const query = db.select().from(fixture).prepare();
  const ssg = query.all();

  scope.set(new FixtureBinding(2));
  expect(await query.all()).toEqual([{ value: 2 }]);
  pending.resolve({ env: { DB: new FixtureBinding(1) } });
  expect(await ssg).toEqual([{ value: 1 }]);
});

test("failed SSG initialization does not poison the next attempt", async () => {
  scope.cold(Promise.reject(new Error("Fixture initialization failed")));
  const query = db.select().from(fixture).prepare();
  await expect(query.all()).rejects.toMatchObject({ cause: { message: "Fixture initialization failed" } });

  scope.cold(Promise.resolve({ env: { DB: new FixtureBinding(3) } }));
  expect(await query.all()).toEqual([{ value: 3 }]);
});
