import { getCloudflareContext, type CloudflareContext } from "@opennextjs/cloudflare";
import {
  createDatabase,
  type DatabaseBinding,
  type DatabaseResult,
  type DatabaseStatement,
} from "@goodluck/db";

declare global {
  interface CloudflareEnv {
    DB: DatabaseBinding;
  }
}

let initializingContext: Promise<CloudflareContext> | undefined;

async function resolveBinding() {
  try {
    return getCloudflareContext().env.DB;
  } catch {
    // SSG queries share only initialization; live Worker requests always resolve their own context first.
    initializingContext ??= getCloudflareContext({ async: true }).finally(() => {
      initializingContext = undefined;
    });
    return (await initializingContext).env.DB;
  }
}

class DeferredStatement implements DatabaseStatement {
  constructor(private readonly query: string, private readonly values: readonly unknown[] = []) {}

  bind(...values: unknown[]) {
    return new DeferredStatement(this.query, values);
  }

  materialize(database: DatabaseBinding) {
    return database.prepare(this.query).bind(...this.values);
  }

  private async current() {
    return this.materialize(await resolveBinding());
  }

  async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
    const statement = await this.current();
    return column === undefined ? statement.first<T>() : statement.first<T>(column);
  }

  async run<T = Record<string, unknown>>(): Promise<DatabaseResult<T>> {
    return (await this.current()).run<T>();
  }

  async all<T = Record<string, unknown>>(): Promise<DatabaseResult<T>> {
    return (await this.current()).all<T>();
  }

  raw<T = unknown[]>(options: { columnNames: true }): Promise<[string[], ...T[]]>;
  raw<T = unknown[]>(options?: { columnNames?: false }): Promise<T[]>;
  async raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[] | [string[], ...T[]]> {
    const statement = await this.current();
    return options?.columnNames ? statement.raw<T>({ columnNames: true }) : statement.raw<T>();
  }
}

// Only SQL and values survive preparation; each execution resolves its own request binding.
const binding: DatabaseBinding = {
  prepare(query) {
    return new DeferredStatement(query);
  },
  async batch<T = unknown>(statements: DatabaseStatement[]) {
    const database = await resolveBinding();
    return database.batch<T>(statements.map((statement) =>
      statement instanceof DeferredStatement ? statement.materialize(database) : statement,
    ));
  },
  async exec(query) {
    return (await resolveBinding()).exec(query);
  },
  async dump() {
    return (await resolveBinding()).dump();
  },
  withSession(constraint) {
    return getCloudflareContext().env.DB.withSession(constraint);
  },
};

export const db = createDatabase(binding);
