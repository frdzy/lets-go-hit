import { createHash } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import pg from "pg";
import { seed } from "../../db/seed.ts";
import { users } from "../../db/schema.ts";

/** Nothing here creates or deletes a database whose name starts in another way. */
const PREFIX = "preview_";

/** Postgres cuts names after 63 bytes. */
const MAX_LENGTH = 63;

/** The last part keeps `fix/header` and `fix-header` apart. */
export function previewDatabase(branch: string, prefix = PREFIX) {
  const id = createHash("sha256").update(branch).digest("hex").slice(0, 6);
  const words = branch
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .slice(0, MAX_LENGTH - prefix.length - id.length - 1)
    .replace(/^_+|_+$/g, "");
  return `${prefix}${words || "branch"}_${id}`;
}

/** Neon's connection pool, for the app. Migrations need the direct address. */
export function pooled(address: string) {
  const url = new URL(address);
  const [first = "", ...rest] = url.hostname.split(".");
  if (url.hostname.endsWith(".neon.tech") && !first.endsWith("-pooler"))
    url.hostname = [`${first}-pooler`, ...rest].join(".");
  return url.href;
}

async function connected<T>(url: string, work: (client: pg.Client) => Promise<T>) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** The live database has people in it. The one that previews start from never does. */
async function refusePeople(client: pg.Client) {
  const table = await client.query(`select to_regclass('"User"') is not null as found`);
  if (!(table.rows as { found: boolean }[])[0]!.found) return;
  if ((await client.query(`select from "User" limit 1`)).rowCount)
    throw new Error("This server's database has people in it, so it is not the one for previews.");
}

const exists = async (client: pg.Client, name: string) =>
  Boolean((await client.query("select from pg_database where datname = $1", [name])).rowCount);

/** A superuser of the server itself has the database open. Our role cannot end that session, only wait. */
const inUseByServer = (error: unknown) =>
  error instanceof pg.DatabaseError &&
  error.code === "42501" &&
  error.message === "permission denied to terminate process";

const WAIT_MS = 30_000;

async function drop(client: pg.Client, name: string, deadline = Date.now() + WAIT_MS) {
  if (!name.startsWith(PREFIX)) throw new Error(`${name} is not a preview database.`);
  for (;;) {
    try {
      await client.query(`drop database if exists ${client.escapeIdentifier(name)} with (force)`);
      return;
    } catch (error) {
      if (!inUseByServer(error) || Date.now() >= deadline) throw error;
      await setTimeout(1000);
    }
  }
}

/** False when a migration changed, or came in between, after the database was made. */
async function canContinue(client: pg.Client, migrationsFolder: string) {
  const table = await client.query("select to_regclass('drizzle.__drizzle_migrations') is not null as found");
  if (!(table.rows as { found: boolean }[])[0]!.found) return true;
  const { rows } = await client.query<{ hash: string }>(
    "select hash from drizzle.__drizzle_migrations order by created_at",
  );
  const files = readMigrationFiles({ migrationsFolder });
  return rows.every(({ hash }, index) => files[index]?.hash === hash);
}

/** Makes the database of one branch ready. `server` is the address of any other database next to it. */
export async function preparePreview(server: string, name: string, migrationsFolder: string) {
  if (!name.startsWith(PREFIX)) throw new Error(`${name} is not a preview database.`);
  const address = new URL(server);
  address.pathname = `/${name}`;
  const url = address.href;

  return connected(server, async (client) => {
    await refusePeople(client);
    // Two pushes can build at once. The second waits here, then finds little to do.
    await client.query("select pg_advisory_lock(hashtext($1))", [name]);

    let isNew = !(await exists(client, name));
    if (!isNew && !(await connected(url, (preview) => canContinue(preview, migrationsFolder)))) {
      await drop(client, name);
      isNew = true;
    }
    if (isNew) await client.query(`create database ${client.escapeIdentifier(name)}`);
    await connected(url, (preview) => migrate(drizzle(preview), { migrationsFolder }));
    return { url, isNew };
  });
}

/** Fills a database that has no people yet. Olive's account goes to `email`, which can get a sign-in code. */
export async function addSampleData(url: string, email: string) {
  await connected(url, (client) =>
    drizzle(client).transaction(async (tx) => {
      if ((await tx.select({ id: users.id }).from(users).limit(1)).length) return;
      await seed(tx);
      await tx.update(users).set({ email: email.toLowerCase() }).where(eq(users.email, "olive@example.com"));
    }),
  );
}

/**
 * Deletes the databases of branches that are gone. `branches` holds all that still exist.
 * `left` are those that stayed in use. The next cleanup tries them again.
 */
export async function deleteOldPreviews(
  server: string,
  branches: string[],
  prefix = PREFIX,
  waitMs = WAIT_MS,
) {
  if (!branches.includes("main")) throw new Error("The list of branches has no main, so it cannot be right.");
  const keep = new Set(branches.map((branch) => previewDatabase(branch, prefix)));
  return connected(server, async (client) => {
    await refusePeople(client);
    const { rows } = await client.query<{ datname: string }>(
      "select datname from pg_database where starts_with(datname, $1) order by datname",
      [prefix],
    );
    const old = rows.map(({ datname }) => datname).filter((name) => !keep.has(name));
    const deadline = Date.now() + waitMs;
    const deleted: string[] = [];
    const left: string[] = [];
    for (const name of old) {
      try {
        await drop(client, name, deadline);
        deleted.push(name);
      } catch (error) {
        if (!inUseByServer(error)) throw error;
        left.push(name);
      }
    }
    return { deleted, left };
  });
}
