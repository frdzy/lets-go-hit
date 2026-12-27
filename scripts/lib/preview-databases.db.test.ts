import { randomBytes } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { Client } from "pg";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { addSampleData, deleteOldPreviews, preparePreview, previewDatabase } from "./preview-databases.ts";

const server = process.env.TEST_DATABASE_URL!;
const drizzle = join(import.meta.dirname, "../../drizzle");

// Other checkouts test on the same Postgres server, so each run uses names of its own.
let prefix: string;
let migrations: string;
let other: string;

async function query(sql: string, database?: string) {
  const url = new URL(server);
  if (database) url.pathname = `/${database}`;
  const client = new Client({ connectionString: url.href });
  await client.connect();
  try {
    return (await client.query<Record<string, unknown>>(sql)).rows;
  } finally {
    await client.end();
  }
}
const databases = async () =>
  (await query(`select datname from pg_database where starts_with(datname, '${prefix}') order by 1`)).map(
    ({ datname }) => datname,
  );
const prepare = (branch: string) => preparePreview(server, previewDatabase(branch, prefix), migrations);

beforeEach(async () => {
  const id = randomBytes(4).toString("hex");
  prefix = `preview_test_${id}_`;
  other = `other_test_${id}`;
  migrations = mkdtempSync(join(tmpdir(), "migrations-"));
  cpSync(drizzle, migrations, { recursive: true });
  await query(`create database ${other}`);
});

afterEach(async () => {
  for (const name of [...(await databases()), other])
    await query(`drop database "${String(name)}" with (force)`);
  rmSync(migrations, { recursive: true });
});

const addMigration = (tag: string, sql: string) => {
  const path = join(migrations, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(path, "utf8")) as { entries: { when: number; tag: string }[] };
  const last = journal.entries.at(-1)!;
  if (last.tag !== tag) journal.entries.push({ ...last, tag, when: last.when + 1 });
  writeFileSync(path, JSON.stringify(journal));
  writeFileSync(join(migrations, `${tag}.sql`), sql);
};

test("a new branch gets a migrated database, and the next push keeps its records", async () => {
  const first = await prepare("one");
  expect(first.isNew).toBe(true);
  const name = previewDatabase("one", prefix);
  expect(new URL(first.url).pathname).toBe(`/${name}`);
  await query(`insert into "User" (id, email) values ('u', 'u@example.com')`, name);

  addMigration("0002_more", "create table more (id int)");
  expect((await prepare("one")).isNew).toBe(false);
  expect(await query(`select id from "User"`, name)).toEqual([{ id: "u" }]);
  expect(await query("select * from more", name)).toEqual([]);
});

test("sample data belongs to the person who opens the preview, and is added once", async () => {
  const { url } = await prepare("one");
  const name = previewDatabase("one", prefix);
  await addSampleData(url, "Me@Example.com");
  const mine = `select count(*)::int as count from "Schedule" s join "User" u on u.id = s."createdByUserId"
    where u.email = 'me@example.com'`;
  expect(await query(mine, name)).toEqual([{ count: 1 }]);

  await query(`delete from "Confirmation"`, name);
  await addSampleData(url, "me@example.com");
  expect(await query(`select count(*)::int as count from "User"`, name)).toEqual([{ count: 4 }]);
  expect(await query(`select id from "Confirmation"`, name)).toEqual([]);
});

test("a migration that changed after it ran starts the database again", async () => {
  addMigration("0002_more", "create table more (id int)");
  await prepare("one");
  addMigration("0002_more", "create table more (id text)");
  expect((await prepare("one")).isNew).toBe(true);
  expect(
    await query(
      "select data_type from information_schema.columns where table_name = 'more'",
      previewDatabase("one", prefix),
    ),
  ).toEqual([{ data_type: "text" }]);
});

test("a migration that fails stops the preview, and a corrected one works", async () => {
  addMigration("0002_more", "create table broken (");
  await expect(prepare("one")).rejects.toThrow();
  addMigration("0002_more", "create table more (id int)");
  await prepare("one");
  expect(await query("select * from more", previewDatabase("one", prefix))).toEqual([]);
});

test("two builds of one branch can run at once", async () => {
  const both = await Promise.all([prepare("one"), prepare("one")]);
  expect(both.map(({ isNew }) => isNew).sort()).toEqual([false, true]);
});

test("cleanup deletes only databases of branches that are gone", async () => {
  await prepare("one");
  await prepare("two");
  expect(await deleteOldPreviews(server, ["main", "two"], prefix)).toEqual({
    deleted: [previewDatabase("one", prefix)],
    left: [],
  });
  expect(await databases()).toEqual([previewDatabase("two", prefix)]);
  expect(await query(`select 1 as found from pg_database where datname = '${other}'`)).toHaveLength(1);
});

// On Neon, the previews' role is no superuser, and a superuser of Neon's own can be in a database.
// Only a superuser can set that up, as on GitHub.
const [me] = await query("select rolsuper from pg_roles where rolname = current_user");
describe.skipIf(!me!.rolsuper)("next to a superuser's session", () => {
  let role: string;
  let limited: string;
  let session: Client;

  beforeEach(async () => {
    role = `role_${other}`;
    const password = randomBytes(16).toString("hex");
    await query(`create role ${role} login createdb password '${password}'`);
    const url = new URL(server);
    url.username = role;
    url.password = password;
    url.pathname = `/${other}`;
    limited = url.href;

    for (const branch of ["one", "two"])
      await preparePreview(limited, previewDatabase(branch, prefix), migrations);
    const inside = new URL(server);
    inside.pathname = `/${previewDatabase("one", prefix)}`;
    session = new Client({ connectionString: inside.href });
    await session.connect();
  });

  afterEach(async () => {
    await session.end();
    for (const name of await databases()) await query(`drop database "${String(name)}" with (force)`);
    await query(`drop role ${role}`);
  });

  test("cleanup waits for the session to end", async () => {
    const cleanup = deleteOldPreviews(limited, ["main"], prefix);
    await setTimeout(1500);
    await session.end();
    expect((await cleanup).left).toEqual([]);
    expect(await databases()).toEqual([]);
  });

  test("cleanup leaves a database that stays open, and deletes the others", async () => {
    expect(await deleteOldPreviews(limited, ["main"], prefix, 0)).toEqual({
      deleted: [previewDatabase("two", prefix)],
      left: [previewDatabase("one", prefix)],
    });
    expect(await databases()).toEqual([previewDatabase("one", prefix)]);
  });
});

test("cleanup deletes nothing when the list of branches cannot be right", async () => {
  await prepare("one");
  await expect(deleteOldPreviews(server, [], prefix)).rejects.toThrow("main");
  expect(await databases()).toHaveLength(1);
});

test("refuses a name that is not a preview, and a server that holds people", async () => {
  await expect(preparePreview(server, "lgpt", migrations)).rejects.toThrow("not a preview database");

  await query(`create table "User" (id text); insert into "User" values ('someone')`, other);
  const live = new URL(server);
  live.pathname = `/${other}`;
  await expect(preparePreview(live.href, previewDatabase("one", prefix), migrations)).rejects.toThrow(
    "people",
  );
  await expect(deleteOldPreviews(live.href, ["main"], prefix)).rejects.toThrow("people");
  expect(await databases()).toEqual([]);
});
