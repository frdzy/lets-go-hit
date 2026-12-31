import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { arrange, type Format } from "../lib/places.ts";
import { withTestDb } from "../tests/test-db.ts";
import * as queries from "./queries.ts";
import { confirmations, schedules, users } from "./schema.ts";

type Db = queries.Db;
const begin = new Date("2100-01-01T18:00:00Z");
const timeZone = "America/New_York";

const addUser = async (db: Db, name: string) =>
  (
    await db
      .insert(users)
      .values({ name, email: `${name.toLowerCase().replaceAll(" ", ".")}@example.com` })
      .returning()
  )[0]!.id;

/** Olive makes a schedule. Gus and Sam have accounts and nothing else. */
async function setUp(db: Db, format: Format = "doubles") {
  const olive = await addUser(db, "Olive");
  const gus = await addUser(db, "Gus");
  const sam = await addUser(db, "Sam");
  const schedule = await queries.addSchedule(db, olive, {
    beginTimestamp: begin,
    court: { kind: "needed" },
    format,
  });
  return { olive, gus, sam, schedule };
}

async function makeLink(db: Db, by: string, schedule: string) {
  const made = await queries.makeGroupLink(db, by, schedule, timeZone);
  if (!made || "refused" in made) throw new Error(`Refused: ${JSON.stringify(made)}`);
  return made.secret;
}

const names = async (db: Db, by: string, schedule: string) =>
  (await queries.findSchedule(db, by, schedule))!.players.map(({ name, status }) => [name, status]);

test("someone with the link sees who plays, and no id, address or person who has not said yes", () =>
  withTestDb(async (db) => {
    const { olive, schedule } = await setUp(db);
    await queries.addConfirmedName(db, olive, schedule, "Ana");
    await queries.invite(db, olive, schedule, { name: "Lee", email: "lee@example.com", timeZone });
    const secret = await makeLink(db, olive, schedule);
    expect(await queries.findGroupLink(db, null, secret)).toEqual({
      kind: "open",
      namesHidden: false,
      beginTimestamp: begin,
      endTimestamp: null,
      createdBy: "Olive",
      format: "doubles",
      court: { kind: "needed" },
      players: [
        { name: "Olive", status: "confirmed", me: false },
        { name: "Ana", status: "confirmed", me: false },
      ],
    });
  }));

test("a person joins once, sees the schedule in their list, and the link then leads there", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    const secret = await makeLink(db, olive, schedule);
    expect(await queries.joinWithGroupLink(db, gus, secret)).toEqual({ scheduleId: schedule });
    expect(await queries.joinWithGroupLink(db, gus, secret)).toEqual({ scheduleId: schedule });
    expect(await names(db, olive, schedule)).toEqual([
      ["Olive", "confirmed"],
      ["Gus", "confirmed"],
    ]);
    expect((await queries.listSchedules(db, gus, "myUpcoming")).map(({ id }) => id)).toEqual([schedule]);
    for (const person of [gus, olive])
      expect(await queries.findGroupLink(db, person, secret)).toEqual({
        kind: "player",
        scheduleId: schedule,
      });
  }));

test("the creator does not see the address of someone who joined", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    await queries.joinWithGroupLink(db, gus, await makeLink(db, olive, schedule));
    expect(JSON.stringify(await queries.findSchedule(db, olive, schedule))).not.toContain("@");
  }));

test("the first to join get the places, also before someone invited, and the next one waits", () =>
  withTestDb(async (db) => {
    const { olive, gus, sam, schedule } = await setUp(db, "singles");
    await queries.invite(db, olive, schedule, { name: "Lee", email: "lee@example.com", timeZone });
    const secret = await makeLink(db, olive, schedule);
    await queries.joinWithGroupLink(db, sam, secret);
    await queries.joinWithGroupLink(db, gus, secret);
    const { format, players } = (await queries.findSchedule(db, olive, schedule))!;
    const { playing, waiting } = arrange(format, players);
    expect([playing, waiting].map((group) => group.map(({ name }) => name))).toEqual([
      ["Olive", "Sam"],
      ["Gus"],
    ]);
  }));

test("someone who was invited or said no is still one player after joining", () =>
  withTestDb(async (db) => {
    const { olive, gus, sam, schedule } = await setUp(db);
    await queries.invite(db, olive, schedule, { name: "G", email: "gus@example.com", timeZone });
    const secret = await makeLink(db, olive, schedule);
    await queries.joinWithGroupLink(db, sam, secret);
    await queries.answerSchedule(db, sam, schedule, "declined");
    for (const person of [gus, sam]) await queries.joinWithGroupLink(db, person, secret);
    expect(await names(db, olive, schedule)).toEqual([
      ["Olive", "confirmed"],
      ["Gus", "confirmed"],
      ["Sam", "confirmed"],
    ]);
  }));

test("a wrong link, one that is off, and one after the schedule began show and change nothing", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    const secret = await makeLink(db, olive, schedule);
    const now = new Date();
    const refuses = async (secret: string, at: Date) => {
      expect(await queries.findGroupLink(db, gus, secret, at)).toBeNull();
      expect(await queries.joinWithGroupLink(db, gus, secret, undefined, at)).toEqual({ refused: "gone" });
    };
    await refuses("wrong", now);
    await refuses("", now);
    await refuses(secret, begin);
    expect(await queries.turnOffGroupLink(db, olive, schedule)).toBe(true);
    await refuses(secret, now);
    expect(await names(db, olive, schedule)).toEqual([["Olive", "confirmed"]]);
  }));

test("each new link works next to the ones before, until all are turned off", () =>
  withTestDb(async (db) => {
    const { olive, gus, sam, schedule } = await setUp(db);
    const first = await makeLink(db, olive, schedule);
    const second = await makeLink(db, olive, schedule);
    expect(second).not.toBe(first);
    await queries.joinWithGroupLink(db, gus, first);
    await queries.joinWithGroupLink(db, sam, second);
    expect(await names(db, olive, schedule)).toHaveLength(3);
    await queries.turnOffGroupLink(db, olive, schedule);
    for (const secret of [first, second]) expect(await queries.findGroupLink(db, null, secret)).toBeNull();
    // Those who joined stay.
    expect(await names(db, olive, schedule)).toHaveLength(3);
  }));

test("the secret is not readable in the database", () =>
  withTestDb(async (db) => {
    const { olive, schedule } = await setUp(db);
    const secret = await makeLink(db, olive, schedule);
    expect(secret).toMatch(/^[\w-]{22}$/);
    expect(JSON.stringify(await db.select().from(schedules))).not.toContain(secret);
  }));

test("only the creator makes a link, turns it off and sees that there is one", () =>
  withTestDb(async (db) => {
    const { olive, gus, sam, schedule } = await setUp(db);
    const secret = await makeLink(db, olive, schedule);
    await queries.joinWithGroupLink(db, gus, secret);
    for (const other of [gus, sam]) {
      expect(await queries.makeGroupLink(db, other, schedule, timeZone)).toBeNull();
      expect(await queries.turnOffGroupLink(db, other, schedule)).toBe(false);
    }
    expect((await queries.findSchedule(db, olive, schedule))!.groupLink).toBe(true);
    expect((await queries.findSchedule(db, gus, schedule))!.groupLink).toBe(false);
    await queries.turnOffGroupLink(db, olive, schedule);
    expect((await queries.findSchedule(db, olive, schedule))!.groupLink).toBe(false);
  }));

test("someone who was removed cannot join again with a link, but can be invited", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    const first = await makeLink(db, olive, schedule);
    await queries.joinWithGroupLink(db, gus, first);
    const row = (await db.select().from(confirmations)).find(({ playerId }) => playerId === gus)!;
    expect(await queries.removePlayer(db, olive, schedule, row.id)).toBe(true);
    for (const secret of [first, await makeLink(db, olive, schedule)]) {
      expect(await queries.findGroupLink(db, gus, secret)).toEqual({ kind: "removed", createdBy: "Olive" });
      expect(await queries.joinWithGroupLink(db, gus, secret)).toEqual({ refused: "removed" });
    }
    expect(await names(db, olive, schedule)).toEqual([["Olive", "confirmed"]]);

    await queries.invite(db, olive, schedule, { name: "Gus", email: "gus@example.com", timeZone });
    expect(await queries.joinWithGroupLink(db, gus, first)).toEqual({ scheduleId: schedule });
  }));

test("a link adds nobody to a long list, and nobody makes links without end", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    const secret = await makeLink(db, olive, schedule);
    for (let i = 1; i < queries.groupLinkLimits.players; i++)
      await queries.addConfirmedName(db, olive, schedule, `P${i}`);
    expect(await queries.joinWithGroupLink(db, gus, secret)).toEqual({ refused: "crowded" });

    for (let i = 1; i < queries.groupLinkLimits.links; i++) await makeLink(db, olive, schedule);
    expect(await queries.makeGroupLink(db, olive, schedule, timeZone)).toEqual({ refused: "links" });
    await db.update(schedules).set({ beginTimestamp: new Date(Date.now() - 1000) });
    expect(await queries.makeGroupLink(db, olive, schedule, timeZone)).toEqual({ refused: "over" });
  }));

test("a player added by name is asked about, and keeps the place when it is the same person", () =>
  withTestDb(async (db) => {
    const { olive, sam, schedule } = await setUp(db, "singles");
    const gusLee = await addUser(db, "gus Lee");
    await queries.addConfirmedName(db, olive, schedule, "Gus");
    const secret = await makeLink(db, olive, schedule);
    await queries.joinWithGroupLink(db, sam, secret);

    expect(await queries.joinWithGroupLink(db, gusLee, secret)).toEqual({
      sameName: "Gus",
      createdBy: "Olive",
    });
    expect(await names(db, olive, schedule)).toHaveLength(3);
    expect(await queries.joinWithGroupLink(db, gusLee, secret, "same")).toEqual({ scheduleId: schedule });
    expect(await names(db, olive, schedule)).toEqual([
      ["Olive", "confirmed"],
      ["gus Lee", "confirmed"],
      ["Sam", "confirmed"],
    ]);

    // The name is taken now, so another Gus is not asked, and cannot take the place by saying so.
    const gusTwo = await addUser(db, "Gus Two");
    expect(await queries.joinWithGroupLink(db, gusTwo, secret, "same")).toEqual({ scheduleId: schedule });
    expect(await names(db, olive, schedule)).toHaveLength(4);
  }));

test("another person with the same name gets a place of their own", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    await queries.addConfirmedName(db, olive, schedule, "Gus");
    await queries.joinWithGroupLink(db, gus, await makeLink(db, olive, schedule), "other");
    expect(await names(db, olive, schedule)).toHaveLength(3);
  }));

test("nobody can take over a player who was invited by email, by saying it is them", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    const invited = await queries.invite(db, olive, schedule, {
      name: "Gus",
      email: "other.gus@example.com",
      timeZone,
    });
    if (!invited || "refused" in invited) throw new Error("Refused");
    await queries.answerInvite(db, invited.secret, "confirmed");
    await queries.joinWithGroupLink(db, gus, await makeLink(db, olive, schedule), "same");
    const [row] = await db.select().from(confirmations).where(eq(confirmations.id, invited.id));
    expect(row!.playerId).toBeNull();
    expect(await names(db, olive, schedule)).toHaveLength(3);
  }));

test("someone who joined and moves up from the waitlist gets the email at their own address", () =>
  withTestDb(async (db) => {
    const { olive, gus, sam, schedule } = await setUp(db, "singles");
    const secret = await makeLink(db, olive, schedule);
    await queries.joinWithGroupLink(db, sam, secret);
    await queries.joinWithGroupLink(db, gus, secret);
    const { movedUp } = await queries.notingMoves(db, schedule, (tx) =>
      queries.answerSchedule(tx, sam, schedule, "declined"),
    );
    expect(movedUp).toHaveLength(1);
    expect(await queries.inviteMovedUp(db, movedUp[0]!)).toEqual({
      id: movedUp[0],
      scheduleId: schedule,
      email: "gus@example.com",
      timeZone,
      secret: null,
    });
    const details = await queries.detailsFor(db, { id: movedUp[0]!, scheduleId: schedule });
    expect(details!.players.find(({ me }) => me)!.name).toBe("Gus");
    // The same limit as for the other emails about places.
    for (let i = 1; i < queries.inviteLimits.perAddress; i++) await queries.inviteMovedUp(db, movedUp[0]!);
    expect(await queries.inviteMovedUp(db, movedUp[0]!)).toBeNull();
  }));

/** Olive offers two singles courts with one link. */
async function setUpTwo(db: Db) {
  const people = await setUp(db, "singles");
  const second = await queries.addSchedule(db, people.olive, {
    beginTimestamp: new Date(begin.getTime() + 24 * 60 * 60 * 1000),
    court: { kind: "needed" },
    format: "singles",
  });
  const made = await queries.makeLinkForSeveral(
    db,
    people.olive,
    [people.schedule, second, second],
    timeZone,
  );
  if (!made || "refused" in made) throw new Error(`Refused: ${JSON.stringify(made)}`);
  return { ...people, second, secret: made.secret };
}
const join = (db: Db, person: string, secret: string, chosen: string) =>
  queries.joinWithGroupLink(db, person, secret, undefined, undefined, chosen);

test("one link for several shows which are full, and no player's name", () =>
  withTestDb(async (db) => {
    const { gus, schedule, second, secret } = await setUpTwo(db);
    expect(await join(db, gus, secret, schedule)).toEqual({ scheduleId: schedule });
    const found = await queries.findGroupLink(db, null, secret);
    expect(found).toMatchObject({
      kind: "several",
      createdBy: "Olive",
      sessions: [
        { id: schedule, isOpen: false, format: "singles" },
        { id: second, isOpen: true, format: "singles" },
      ],
    });
    expect(JSON.stringify(found)).not.toContain("Gus");
  }));

test("with one link for several, each person takes one, and another only after a no", () =>
  withTestDb(async (db) => {
    const { olive, gus, sam, schedule, second, secret } = await setUpTwo(db);
    await join(db, gus, secret, schedule);
    // A second press leads to the one that they have.
    expect(await join(db, gus, secret, second)).toEqual({ scheduleId: schedule });
    expect(await queries.findGroupLink(db, gus, secret)).toEqual({ kind: "player", scheduleId: schedule });
    expect(await join(db, sam, secret, schedule)).toEqual({ refused: "full" });
    expect(await names(db, olive, second)).toEqual([["Olive", "confirmed"]]);

    await queries.answerSchedule(db, gus, schedule, "declined");
    expect(await queries.findGroupLink(db, gus, secret)).toMatchObject({ kind: "several" });
    expect(await join(db, gus, secret, second)).toEqual({ scheduleId: second });
    expect(await join(db, sam, secret, schedule)).toEqual({ scheduleId: schedule });
  }));

test("a session leaves a link for several when it is deleted, turned off or not the one of the link", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule, second, secret } = await setUpTwo(db);
    // Without a choice, nobody lands in a session that they did not pick.
    expect(await queries.joinWithGroupLink(db, gus, secret)).toEqual({ refused: "gone" });
    expect(await join(db, gus, secret, "other")).toEqual({ refused: "gone" });
    await queries.turnOffGroupLink(db, olive, schedule);
    expect(await join(db, gus, secret, schedule)).toEqual({ refused: "gone" });
    // One is left, so the link is like any other.
    expect(await queries.findGroupLink(db, gus, secret)).toMatchObject({ kind: "open" });
    await queries.deleteSchedule(db, olive, second);
    expect(await queries.findGroupLink(db, gus, secret)).toBeNull();
  }));

test("someone who was removed from one session does not see it in a link for several", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule, second, secret } = await setUpTwo(db);
    await join(db, gus, secret, schedule);
    const player = (await queries.findSchedule(db, olive, schedule))!.players.find(
      ({ name }) => name === "Gus",
    );
    await queries.removePlayer(db, olive, schedule, player!.id);
    expect(await queries.findGroupLink(db, gus, secret)).toMatchObject({
      kind: "several",
      sessions: [{ id: second }],
    });
    expect(await join(db, gus, secret, schedule)).toEqual({ refused: "removed" });
  }));

test("only the maker makes one link for several, and not for a session that has begun or of a team", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule, second } = await setUpTwo(db);
    const make = (by: string, ...ids: string[]) => queries.makeLinkForSeveral(db, by, ids, timeZone);
    expect(await make(gus, schedule, second)).toBeNull();
    expect(await make(olive, schedule, "other")).toBeNull();
    expect(await make(olive)).toBeNull();
    const teamId = await queries.addTeam(db, olive, "Aces");
    await db.update(schedules).set({ teamId }).where(eq(schedules.id, second));
    expect(await make(olive, schedule, second)).toBeNull();
    await db
      .update(schedules)
      .set({ beginTimestamp: new Date(0) })
      .where(eq(schedules.id, schedule));
    expect(await make(olive, schedule)).toEqual({ refused: "over" });
  }));
