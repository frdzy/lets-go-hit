import { createFileRoute } from "@tanstack/react-router";
import { sql } from "drizzle-orm";
import { withDb } from "../../db/client.ts";
import { log } from "../../lib/log.ts";

/** Asks the database, so a scheduled call also keeps a small database from going to sleep. */
export const Route = createFileRoute("/healthz")({
  server: {
    handlers: {
      GET: async () => {
        try {
          await withDb((db) => db.execute(sql`select 1`));
          return new Response("ok");
        } catch (error) {
          log.error("health.failed", error);
          return new Response("The database does not answer.", { status: 503 });
        }
      },
    },
  },
});
