import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";

export type {
  D1Database as DatabaseBinding,
  D1PreparedStatement as DatabaseStatement,
  D1Result as DatabaseResult,
} from "@cloudflare/workers-types";

export function createDatabase(binding: D1Database) {
  return drizzle(binding);
}
