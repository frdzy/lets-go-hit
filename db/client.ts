import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { getEnv } from "../lib/env.ts";
import type { Db } from "./queries.ts";

/**
 * Opens one connection for one piece of work. A Worker cannot keep a connection
 * between requests. Hyperdrive keeps the real connections open, so this is cheap.
 */
export async function withDb<T>(work: (db: Db) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: getEnv().HYPERDRIVE.connectionString });
  await client.connect();
  try {
    return await work(drizzle(client));
  } finally {
    await client.end();
  }
}
