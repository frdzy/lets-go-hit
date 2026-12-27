import { readFileSync } from "node:fs";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import * as queries from "./queries.ts";

/** Builds a database as the RedwoodJS app left it, adds rows, then applies this app's migrations. */
const name = `${new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)}_redwood`;
const url = new URL(process.env.TEST_DATABASE_URL!);
url.pathname = `/${name}`;

async function onServer(...commands: string[]) {
  const server = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await server.connect();
  for (const command of commands) await server.query(command);
  await server.end();
}

let client: Client;

beforeAll(async () => {
  await onServer(`drop database if exists "${name}" with (force)`, `create database "${name}"`);
  client = new Client({ connectionString: url.href });
  await client.connect();
  await client.query(readFileSync(join(import.meta.dirname, "../tests/fixtures/redwood-schema.sql"), "utf8"));
  // An unfinished invite feature of the old app once changed the live database too.
  await client.query(`
    alter table "Confirmation"
      alter "playerId" drop not null,
      add "targetType" text not null default 'verified',
      add "manualName" text,
      add "createdTime" timestamp(3) not null default now();
    create table "Invitation" (
      id text primary key, email text not null default '', "emailSuccess" boolean not null default false,
      "confirmationId" text not null, "hashedCode" text not null, "invitedByUserId" text not null,
      "invitedTime" timestamp(3) not null
    );
    create unique index "Invitation_confirmationId_key" on "Invitation" ("confirmationId");
    insert into "Invitation" values
      ('old-invite', 'sam@example.com', true, 'c-2', 'hash', 'u-olive', '2025-04-12T10:00:00');
  `);
  await client.query(`
    insert into "User" (id, email, name, "hashedPassword", salt) values
      ('u-olive', 'Olive@Example.com', 'Olive', 'hash', 'salt'),
      ('u-gus', 'gus@example.com', '', 'hash', 'salt'),
      ('u-twin-1', 'Twin@example.com', '', 'hash', 'salt'),
      ('u-twin-2', 'twin@example.com', '', 'hash', 'salt');
    insert into "UserCredential" (id, "userId", "publicKey", counter) values ('key', 'u-olive', 'x', 1);
    insert into "CourtLocation" (id, name, "addedById") values ('court', 'Made-up Park', 'u-olive');
    insert into "Reservation" values
      ('reservation', '2030-01-01T10:00:00', '2030-01-01T11:00:00', 'court', 'u-olive');
    insert into "Schedule" values ('schedule', '2030-01-01T10:00:00', 'reservation', 'u-olive');
    insert into "Confirmation" values
      ('c-1', 'u-olive', 'confirmed', 'schedule'),
      ('c-2', 'u-gus', null, 'schedule'),
      ('c-broken', 'u-gone', 'confirmed', 'schedule');
  `);
  await migrate(drizzle(client), { migrationsFolder: join(import.meta.dirname, "../drizzle") });
});

afterAll(async () => {
  await client.end();
  await onServer(`drop database "${name}" with (force)`);
});

test("people keep their schedules, reservations and courts", async () => {
  const db = drizzle(client);
  const schedule = await queries.findSchedule(db, "u-olive", "schedule");
  expect(schedule).toMatchObject({
    // Prisma wrote UTC, so this must not move with the time zone of the machine.
    beginTimestamp: new Date("2030-01-01T10:00:00Z"),
    createdBy: "Olive",
    // Nobody was asked if it is singles or doubles.
    format: "either",
    mine: true,
    reservation: { id: "reservation", court: "Made-up Park" },
    players: [
      { id: "c-1", name: "Olive", me: true, status: "confirmed", invitation: null },
      { id: "c-2", name: "", me: false, status: "invited", invitation: null },
    ],
  });
  expect(await queries.listCourts(db, "u-olive")).toMatchObject([{ id: "court", mine: true }]);
});

test("email addresses get small letters, unless two accounts would get the same one", async () => {
  const { rows } = await client.query('select id, email from "User" order by id');
  expect(rows).toEqual([
    { id: "u-gus", email: "gus@example.com" },
    { id: "u-olive", email: "olive@example.com" },
    { id: "u-twin-1", email: "Twin@example.com" },
    { id: "u-twin-2", email: "twin@example.com" },
  ]);
});

test("passwords, passkeys and a row with a broken link stay in the database", async () => {
  const count = async (query: string) => (await client.query(query)).rowCount;
  expect(await count(`select from "User" where "hashedPassword" = 'hash' and salt = 'salt'`)).toBe(4);
  expect(await count(`select from "UserCredential"`)).toBe(1);
  expect(await count(`select from "Confirmation" where id = 'c-broken'`)).toBe(1);
  await expect(
    client.query(`insert into "Confirmation" values ('c-new', 'u-gone', 'confirmed', 'schedule')`),
  ).rejects.toThrow("foreign key");
});

test("the invitations of the old app are kept apart, and new ones work", async () => {
  const { rows } = await client.query(`select id, email from "RedwoodInvitation"`);
  expect(rows).toEqual([{ id: "old-invite", email: "sam@example.com" }]);
  const invited = await queries.invite(drizzle(client), "u-olive", "schedule", {
    name: "Lee",
    email: "lee@example.com",
    timeZone: "UTC",
  });
  expect(invited).toMatchObject({ email: "lee@example.com" });
});
