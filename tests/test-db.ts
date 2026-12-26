import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import type { Db } from "../db/queries.ts";

class Undo extends Error {}

/**
 * Runs a test in a transaction and always rolls it back, so tests never see each other's rows.
 * Drizzle opens the transaction, because then a transaction in the test becomes a part of it.
 */
export async function withTestDb(test: (db: Db) => Promise<void>) {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await client.connect();
  try {
    await drizzle(client).transaction(async (tx) => {
      await test(tx);
      throw new Undo();
    });
  } catch (error) {
    if (!(error instanceof Undo)) throw error;
  } finally {
    await client.end();
  }
}
