/**
 * This checkout's local databases.
 *
 *   sync [dev|test|e2e]    create the database, apply migrations, add sample data
 *   reset [dev|test|e2e]   delete the database, then sync
 *   status                 list this project's databases and find leftovers
 *   check                  fail when db/schema.ts and drizzle/ differ
 *   drop                   delete all databases that only this checkout uses
 *   migrate-production     apply migrations to DATABASE_URL_UNPOOLED from the shell
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, relative } from "node:path";
import { parseEnv } from "node:util";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { seed } from "../db/seed.ts";
import { loadEnv } from "../lib/load-env.ts";

const targets = { dev: "DATABASE_URL_UNPOOLED", test: "TEST_DATABASE_URL", e2e: "E2E_DATABASE_URL" } as const;
type Target = keyof typeof targets;

const root = join(import.meta.dirname, "..");
const migrationsFolder = join(root, "drizzle");

class Problem extends Error {}

/** Every command here can delete data, so it must never reach a database on another machine. */
export function assertLocal(url: string) {
  const { hostname } = new URL(url);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname))
    throw new Problem(`${hostname} is not this machine. Local database commands refuse it.`);
}

function urlFor(target: Target) {
  const url = process.env[targets[target]];
  if (!url) throw new Problem(`${targets[target]} is missing. Run scripts/setup.sh first.`);
  assertLocal(url);
  return url;
}

const nameOf = (url: string) => decodeURIComponent(new URL(url).pathname.slice(1));

async function withClient<T>(url: string, work: (client: pg.Client) => Promise<T>) {
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
  } catch (error) {
    const reason = (error as Error).message || (error as { code?: string }).code;
    throw new Problem(`Cannot connect to Postgres: ${reason}. Run scripts/setup.sh.`, { cause: error });
  }
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Postgres cannot create or delete the database that you are connected to. */
function withServer<T>(url: string, work: (client: pg.Client) => Promise<T>) {
  const server = new URL(url);
  server.pathname = "/postgres";
  return withClient(server.href, work);
}

async function sync(target: Target) {
  const url = urlFor(target);
  const name = nameOf(url);
  await withServer(url, async (client) => {
    const found = await client.query("select from pg_database where datname = $1", [name]);
    if (found.rowCount) return;
    try {
      await client.query(`create database ${client.escapeIdentifier(name)}`);
    } catch (error) {
      // Another process created it between the two queries.
      if (!["42P04", "23505"].includes((error as { code: string }).code)) throw error;
    }
  });
  await withClient(url, async (client) => {
    // Two commands can sync the same database at once. The second waits, then finds nothing to do.
    await client.query("select pg_advisory_lock(4242)");
    const db = drizzle(client);
    await migrate(db, { migrationsFolder });
    // Tests make their own rows, so only the other two get sample data.
    if (target !== "test") await seed(db);
  });
  console.log(`Database ready: ${name}`);
}

async function drop(target: Target) {
  const url = urlFor(target);
  await withServer(url, (client) =>
    client.query(`drop database if exists ${client.escapeIdentifier(nameOf(url))} with (force)`),
  );
  console.log(`Database deleted: ${nameOf(url)}`);
}

/** Names of the databases that the other checkouts use. */
function databasesOfOthers() {
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const here = git("rev-parse", "--show-toplevel");
  const inside = relative(here, root);
  const names = git("worktree", "list", "--porcelain")
    .split("\n")
    .filter((line) => line.startsWith("worktree ") && line !== `worktree ${here}`)
    .map((line) => join(line.slice("worktree ".length), inside, ".env.local"))
    .filter((path) => existsSync(path))
    .flatMap((path) => {
      const env = parseEnv(readFileSync(path, "utf8"));
      return Object.values(targets).flatMap((key) => (env[key] ? [nameOf(env[key])] : []));
    });
  return new Set(names);
}

async function status() {
  const url = urlFor("dev");
  const mine = new Set((Object.keys(targets) as Target[]).map((target) => nameOf(urlFor(target))));
  const others = databasesOfOthers();
  const project = nameOf(url).split("_dev")[0]!;
  const { rows } = await withServer(url, (client) =>
    client.query<{ name: string; size: string }>(
      `select datname as name, pg_size_pretty(pg_database_size(datname)) as size
       from pg_database where datname ~ $1 order by datname`,
      [`^${project}_(dev|test|e2e)(_|$)`],
    ),
  );
  const owner = (name: string) =>
    mine.has(name)
      ? "this checkout"
      : others.has(name)
        ? "another worktree"
        : "leftover, no worktree uses it";
  console.table(rows.map(({ name, size }) => ({ name, size, "used by": owner(name) })));
}

/** Generates into a copy. A new file there means that a migration is missing. */
function check() {
  const copy = "node_modules/.cache/drizzle-check";
  rmSync(join(root, copy), { recursive: true, force: true });
  cpSync(migrationsFolder, join(root, copy), { recursive: true });
  const count = (folder: string) => readdirSync(folder).filter((file) => file.endsWith(".sql")).length;
  execFileSync("pnpm", ["exec", "drizzle-kit", "check"], { cwd: root, stdio: "inherit" });
  execFileSync("pnpm", ["exec", "drizzle-kit", "generate"], {
    cwd: root,
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, DRIZZLE_OUT: `./${copy}` },
  });
  if (count(join(root, copy)) !== count(migrationsFolder))
    throw new Problem("db/schema.ts has changes without a migration. Run: pnpm db:generate");
  console.log("Schema and migrations match.");
}

async function migrateProduction() {
  // Read the shell only. .env.local points at this machine.
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) throw new Problem("Set DATABASE_URL_UNPOOLED in the shell to the production address.");
  await withClient(url, async (client) => {
    await client.query("select pg_advisory_lock(4242)");
    await migrate(drizzle(client), { migrationsFolder });
  });
  console.log(`Migrations applied to ${new URL(url).hostname}.`);
}

async function main([command, name = "dev"]: string[]) {
  if (command === "migrate-production") return migrateProduction();
  loadEnv();
  if (!(name in targets)) throw new Problem(`Unknown database: ${name}. Use dev, test or e2e.`);
  const target = name as Target;
  switch (command) {
    case "sync":
      return sync(target);
    case "reset":
      await drop(target);
      return sync(target);
    case "drop": {
      // A settings file that was copied by hand can name another checkout's databases.
      const others = databasesOfOthers();
      for (const each of Object.keys(targets) as Target[]) {
        const name = nameOf(urlFor(each));
        if (others.has(name)) console.log(`Kept ${name}. Another checkout uses it.`);
        else await drop(each);
      }
      return;
    }
    case "status":
      return status();
    case "check":
      return check();
    default:
      throw new Problem("Use one of: sync, reset, status, check, drop, migrate-production.");
  }
}

if (import.meta.main) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
