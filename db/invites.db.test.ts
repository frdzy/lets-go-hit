import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { arrange } from "../lib/places.ts";
import { withTestDb } from "../tests/test-db.ts";
import * as queries from "./queries.ts";
import { confirmations, invitations, inviteEmails, schedules, users } from "./schema.ts";

type Db = queries.Db;
const begin = new Date("2100-01-01T18:00:00Z");

/** Olive makes a schedule. Gus and Sam have accounts and nothing else. */
async function setUp(db: Db, format: "singles" | "doubles" | "either" = "either") {
  const people = await db
    .insert(users)
    .values(["Olive", "Gus", "Sam"].map((name) => ({ name, email: `${name.toLowerCase()}@example.com` })))
    .returning();
  const [olive, gus, sam] = people.map(({ id }) => id) as [string, string, string];
  await queries.addSchedule(db, olive, { beginTimestamp: begin, reservationId: null, format });
  const [schedule] = await db.select().from(schedules);
  return { olive, gus, sam, schedule: schedule!.id };
}

const lee = { name: "Lee", email: "lee@example.com" };

async function inviteOne(db: Db, by: string, schedule: string, person = lee) {
  const invited = await queries.invite(db, by, schedule, person);
  if (!invited || "refused" in invited) throw new Error(`Refused: ${JSON.stringify(invited)}`);
  return invited;
}

const statuses = async (db: Db, person: string, schedule: string) =>
  (await queries.findSchedule(db, person, schedule))!.players.map(({ name, status }) => [name, status]);

test("a guest answers with the link, and can change the answer", () =>
  withTestDb(async (db) => {
    const { olive, schedule } = await setUp(db);
    const { secret } = await inviteOne(db, olive, schedule);
    expect(await queries.findInvite(db, secret)).toEqual({
      beginTimestamp: begin,
      createdBy: "Olive",
      format: "either",
      reservation: null,
      players: [
        { name: "Olive", status: "confirmed", me: false },
        { name: "Lee", status: "invited", me: true },
      ],
    });
    expect(await queries.answerInvite(db, secret, "confirmed")).toBe(true);
    expect(await statuses(db, olive, schedule)).toEqual([
      ["Olive", "confirmed"],
      ["Lee", "confirmed"],
    ]);
    expect(await queries.answerInvite(db, secret, "declined")).toBe(true);
    expect(await statuses(db, olive, schedule)).toEqual([
      ["Olive", "confirmed"],
      ["Lee", "declined"],
    ]);
  }));

test("a wrong link, an old one, and one after the schedule began show and change nothing", () =>
  withTestDb(async (db) => {
    const { olive, schedule } = await setUp(db);
    const first = await inviteOne(db, olive, schedule);
    const second = await queries.inviteAgain(db, olive, schedule, first.id);
    if (!second || "refused" in second) throw new Error("Refused");
    const now = new Date();
    for (const [secret, at] of [
      ["wrong", now],
      [first.secret, now],
      [second.secret, begin],
    ] as const) {
      expect(await queries.findInvite(db, secret, at)).toBeNull();
      expect(await queries.answerInvite(db, secret, "confirmed", at)).toBe(false);
    }
    expect(await queries.findInvite(db, second.secret)).not.toBeNull();
    expect(await queries.removePlayer(db, olive, schedule, first.id)).toBe(true);
    expect(await queries.findInvite(db, second.secret)).toBeNull();
  }));

test("the secret is not readable in the database", () =>
  withTestDb(async (db) => {
    const { olive, schedule } = await setUp(db);
    const { secret } = await inviteOne(db, olive, schedule);
    expect(secret).toMatch(/^[\w-]{22}$/);
    expect(JSON.stringify(await db.select().from(invitations))).not.toContain(secret);
  }));

test("only the creator adds, invites and removes, and not themselves", () =>
  withTestDb(async (db) => {
    const { olive, gus, sam, schedule } = await setUp(db);
    const invited = await inviteOne(db, olive, schedule, { name: "Gus", email: "gus@example.com" });
    const before = await db.select().from(confirmations);
    for (const person of [gus, sam]) {
      expect(await queries.addConfirmedName(db, person, schedule, "X")).toBe(false);
      expect(await queries.invite(db, person, schedule, lee)).toBeNull();
      expect(await queries.inviteAgain(db, person, schedule, invited.id)).toBeNull();
      expect(await queries.removePlayer(db, person, schedule, invited.id)).toBe(false);
    }
    const [own] = before.filter(({ playerId }) => playerId === olive);
    expect(await queries.removePlayer(db, olive, schedule, own!.id)).toBe(false);
    expect(await db.select().from(confirmations)).toEqual(before);

    // A player of another schedule is not one of this one.
    await queries.addSchedule(db, gus, { beginTimestamp: begin, reservationId: null });
    const other = (await queries.listSchedules(db, gus, "myUpcoming")).find(({ mine }) => mine)!;
    expect(await queries.removePlayer(db, gus, other.id, invited.id)).toBe(false);
    expect(await queries.inviteAgain(db, gus, other.id, invited.id)).toBeNull();
  }));

test("only the creator sees the address, and nobody learns if it has an account", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    const { id, secret } = await inviteOne(db, olive, schedule, { name: "G", email: "gus@example.com" });
    await inviteOne(db, olive, schedule);
    const mine = (await queries.findSchedule(db, olive, schedule))!.players;
    expect(mine.map(({ name, invitation }) => [name, invitation])).toEqual([
      ["Olive", null],
      ["G", { email: "gus@example.com", sent: false }],
      ["Lee", { email: "lee@example.com", sent: false }],
    ]);
    // Both look the same: no other name, and nothing about an account.
    expect(Object.keys(mine[1]!)).toEqual(Object.keys(mine[2]!));

    const seen = [await queries.findSchedule(db, gus, schedule), await queries.findInvite(db, secret)];
    expect(JSON.stringify(seen)).not.toContain("@");
    await queries.markSent(db, id);
    expect((await queries.findSchedule(db, olive, schedule))!.players[1]!.invitation!.sent).toBe(true);
  }));

test("someone with an account has the schedule in their list, and answers there", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    await inviteOne(db, olive, schedule, { name: "G", email: "gus@example.com" });
    expect((await queries.listSchedules(db, gus, "myUpcoming")).map(({ id }) => id)).toEqual([schedule]);
    expect(await queries.answerSchedule(db, gus, schedule, "confirmed")).toBe(true);
    expect(await statuses(db, olive, schedule)).toEqual([
      ["Olive", "confirmed"],
      ["Gus", "confirmed"],
    ]);
  }));

test("the first to say yes get the places, and the next moves up", () =>
  withTestDb(async (db) => {
    const { olive, gus, sam, schedule } = await setUp(db, "singles");
    for (const name of ["gus", "sam"])
      await inviteOne(db, olive, schedule, { name, email: `${name}@example.com` });
    const waiting = async () => {
      const { format, players } = (await queries.findSchedule(db, olive, schedule))!;
      return arrange(format, players).waiting.map(({ name }) => name);
    };
    await queries.answerSchedule(db, sam, schedule, "confirmed");
    await queries.answerSchedule(db, gus, schedule, "confirmed");
    expect(await waiting()).toEqual(["Gus"]);
    // A second yes does not lose the place.
    await queries.answerSchedule(db, sam, schedule, "confirmed");
    await queries.addConfirmedName(db, olive, schedule, "Ana");
    expect(await waiting()).toEqual(["Gus", "Ana"]);
    await queries.answerSchedule(db, sam, schedule, "declined");
    expect(await waiting()).toEqual(["Ana"]);
    // Coming back means the end of the line.
    await queries.answerSchedule(db, sam, schedule, "confirmed");
    expect(await waiting()).toEqual(["Ana", "Sam"]);
  }));

test("one person is on a schedule once", () =>
  withTestDb(async (db) => {
    const { olive, schedule } = await setUp(db);
    await inviteOne(db, olive, schedule);
    for (const email of ["lee@example.com", "olive@example.com"])
      expect(await queries.invite(db, olive, schedule, { name: "X", email })).toEqual({
        refused: "duplicate",
      });
    // A refusal sends nothing, so it does not count.
    expect(await db.$count(inviteEmails)).toBe(1);
  }));

test("the emails for one address are limited, also after the player was removed", () =>
  withTestDb(async (db) => {
    const { olive, schedule } = await setUp(db);
    for (let i = 0; i < queries.inviteLimits.perAddress; i++) {
      const { id } = await inviteOne(db, olive, schedule);
      await queries.removePlayer(db, olive, schedule, id);
    }
    expect(await queries.invite(db, olive, schedule, lee)).toEqual({ refused: "addressLimit" });
    expect(await statuses(db, olive, schedule)).toEqual([["Olive", "confirmed"]]);
  }));

test("the emails of one person are limited to a number for each day", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    for (let i = 0; i < queries.inviteLimits.perDay; i++)
      await inviteOne(db, olive, schedule, { name: "P", email: `p${i}@example.com` });
    expect(await queries.invite(db, olive, schedule, lee)).toEqual({ refused: "limit" });

    await queries.addSchedule(db, gus, { beginTimestamp: begin, reservationId: null });
    const [other] = await queries.listSchedules(db, gus, "myUpcoming");
    await inviteOne(db, gus, other!.id);

    await db.update(inviteEmails).set({ createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) });
    await inviteOne(db, olive, schedule);
  }));

test("nobody is invited to a schedule that has begun", () =>
  withTestDb(async (db) => {
    const { olive, schedule } = await setUp(db);
    await db.update(schedules).set({ beginTimestamp: new Date(Date.now() - 1000) });
    expect(await queries.invite(db, olive, schedule, lee)).toEqual({ refused: "over" });
  }));

test("a deleted schedule takes its links with it", () =>
  withTestDb(async (db) => {
    const { olive, schedule } = await setUp(db);
    const { secret } = await inviteOne(db, olive, schedule);
    expect(await queries.deleteSchedule(db, olive, schedule)).toBe(true);
    expect(await queries.findInvite(db, secret)).toBeNull();
    expect(await db.$count(invitations)).toBe(0);
    expect(await db.$count(confirmations, eq(confirmations.scheduleId, schedule))).toBe(0);
  }));
