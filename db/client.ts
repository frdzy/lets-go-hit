import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { getEnv } from "../lib/env.ts";
import type { Db } from "./queries.ts";

/**
 * Opens one connection for one piece of work. A Worker cannot keep a connection
 * between requests. In production, DATABASE_URL is the address of Neon's connection pool.
 */
export async function withDb<T>(work: (db: Db) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: getEnv().DATABASE_URL });
  await client.connect();
  try {
    return await work(drizzle(client));
  } finally {
    await client.end();
  }
}
