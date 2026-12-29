import { and, eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { withTestDb } from "../tests/test-db.ts";
import * as queries from "./queries.ts";
import { confirmations, users } from "./schema.ts";

type Db = queries.Db;
const begin = new Date("2100-01-01T18:00:00Z");
const timeZone = "America/New_York";

const addUser = async (db: Db, name: string) =>
  (
    await db
      .insert(users)
      .values({ name, email: `${name.toLowerCase()}@example.com` })
      .returning()
  )[0]!.id;

const input = { beginTimestamp: begin, court: { kind: "needed" as const }, format: "singles" as const };

async function makeLink(db: Db, by: string, schedule: string) {
  const made = await queries.makeGroupLink(db, by, schedule, timeZone);
  if (!made || "refused" in made) throw new Error(`Refused: ${JSON.stringify(made)}`);
  return made.secret;
}

const rowOf = async (db: Db, schedule: string, person: string) =>
  (
    await db
      .select()
      .from(confirmations)
      .where(and(eq(confirmations.scheduleId, schedule), eq(confirmations.playerId, person)))
  )[0];

/** Cap leads the team. Olive is on it and makes a session. Gus and Sam have accounts and nothing else. */
async function setUp(db: Db) {
  const cap = await addUser(db, "Cap");
  const olive = await addUser(db, "Olive");
  const gus = await addUser(db, "Gus");
  const sam = await addUser(db, "Sam");
  const team = await queries.addTeam(db, cap, "Aces");
  const first = (await queries.addSchedule(db, cap, { ...input, teamId: team }))!;
  await queries.joinWithGroupLink(db, olive, await makeLink(db, cap, first));
  await queries.sayYes(db, cap, first, (await rowOf(db, first, olive))!.id, true);
  const schedule = (await queries.addSchedule(db, olive, { ...input, teamId: team }))!;
  const secret = await makeLink(db, olive, schedule);
  return { cap, olive, gus, sam, team, schedule, secret };
}

const names = (schedule: { players: { name: string; status: string }[] } | null) =>
  schedule?.players.map(({ name }) => name);

test("someone new with the link sees the team, the time and what is taken, but no name", () =>
  withTestDb(async (db) => {
    const { cap, olive, gus, schedule, secret } = await setUp(db);
    await queries.addConfirmedName(db, olive, schedule, "Ana");
    for (const person of [null, gus]) {
      const seen = await queries.findGroupLink(db, person, secret);
      expect(seen).toEqual({
        kind: "open",
        namesHidden: true,
        beginTimestamp: begin,
        endTimestamp: null,
        createdBy: "Aces",
        format: "singles",
        court: { kind: "needed" },
        players: [
          { name: "Player", status: "confirmed", me: false },
          { name: "Player", status: "confirmed", me: false },
        ],
      });
      expect(JSON.stringify(seen)).not.toMatch(/Olive|Ana/);
    }
    // The captain is on the team.
    expect(await queries.findGroupLink(db, cap, secret)).toMatchObject({
      namesHidden: false,
      createdBy: "Olive",
      players: [{ name: "Olive" }, { name: "Ana" }],
    });
  }));

test("someone on the team joins at once and sees the names", () =>
  withTestDb(async (db) => {
    const { cap, schedule, secret } = await setUp(db);
    await queries.joinWithGroupLink(db, cap, secret);
    expect(await queries.findSchedule(db, cap, schedule)).toMatchObject({
      namesHidden: false,
      players: [
        { name: "Olive", waits: false },
        { name: "Cap", waits: false },
      ],
    });
  }));

test("someone new is in line from their own yes, and sees no names until someone says yes", () =>
  withTestDb(async (db) => {
    const { cap, olive, gus, sam, schedule, secret } = await setUp(db);
    expect(await queries.joinWithGroupLink(db, gus, secret)).toMatchObject({ scheduleId: schedule });
    await queries.joinWithGroupLink(db, cap, secret);

    for (const seen of [
      await queries.findSchedule(db, gus, schedule),
      (await queries.listSchedules(db, gus, "myUpcoming"))[0]!,
    ]) {
      expect(seen).toMatchObject({ namesHidden: true, createdBy: "Aces", groupLink: false });
      // Gus holds the second place, although Cap needs no yes.
      expect(seen!.players.map(({ name, me, waits }) => [name, me, waits])).toEqual([
        ["Player", false, false],
        ["Gus", true, true],
        ["Player", false, false],
      ]);
      expect(JSON.stringify(seen)).not.toMatch(/Olive|Cap/);
    }

    const row = (await rowOf(db, schedule, gus))!.id;
    for (const other of [gus, sam]) {
      expect(await queries.sayYes(db, other, schedule, row, false)).toBe(false);
      expect(await queries.sayYes(db, other, schedule, row, true)).toBe(false);
    }
    const before = (await rowOf(db, schedule, gus))!.confirmedAt;
    expect(await queries.sayYes(db, olive, schedule, row, false)).toBeTruthy();
    expect((await rowOf(db, schedule, gus))!.confirmedAt).toEqual(before);
    const after = await queries.findSchedule(db, gus, schedule);
    expect(after).toMatchObject({ namesHidden: false, createdBy: "Olive" });
    expect(names(after)).toEqual(["Olive", "Gus", "Cap"]);
  }));

test("someone who sees no names does not learn who booked the court", () =>
  withTestDb(async (db) => {
    const { olive, gus, team, schedule, secret } = await setUp(db);
    await queries.addCourt(db, olive, { name: "Made-up Park", address: "1 Made-up Road", notes: null });
    const [court] = await queries.listCourts(db, olive);
    await queries.updateSchedule(db, olive, schedule, {
      ...input,
      teamId: team,
      court: {
        kind: "booked",
        courtLocationId: court!.id,
        beginTimestamp: begin,
        endTimestamp: new Date(begin.getTime() + 60 * 60 * 1000),
      },
    });
    const bookedUntil = { name: "Made-up Park", endTimestamp: new Date("2100-01-01T19:00:00Z") };

    const link = await queries.findGroupLink(db, gus, secret);
    expect(link).toMatchObject({ court: bookedUntil });
    expect(JSON.stringify(link)).not.toMatch(/Olive|Road|bookedBy/);

    await queries.joinWithGroupLink(db, gus, secret);
    const before = await queries.findSchedule(db, gus, schedule);
    expect(before!.court).toMatchObject({ ...bookedUntil, address: "1 Made-up Road", bookedBy: null });
    expect(JSON.stringify(before)).not.toContain("Olive");

    await queries.sayYes(db, olive, schedule, (await rowOf(db, schedule, gus))!.id, false);
    const after = await queries.findSchedule(db, gus, schedule);
    expect(after!.court).toMatchObject({ bookedBy: { name: "Olive", me: false, organizer: true } });
  }));

test("a yes counts for one session, and only the captain can add the person to the team", () =>
  withTestDb(async (db) => {
    const { cap, olive, gus, team, schedule, secret } = await setUp(db);
    await queries.joinWithGroupLink(db, gus, secret);
    const row = (await rowOf(db, schedule, gus))!.id;
    // The one who made the session cannot add to the team, also not together with the yes.
    expect(await queries.sayYes(db, olive, schedule, row, true)).toBe(false);
    expect(await queries.sayYes(db, olive, schedule, row, false)).toBeTruthy();

    const next = (await queries.addSchedule(db, olive, { ...input, teamId: team }))!;
    const nextSecret = await makeLink(db, olive, next);
    await queries.joinWithGroupLink(db, gus, nextSecret);
    expect((await queries.findSchedule(db, gus, next))!.namesHidden).toBe(true);

    // The captain sees a session of the team without playing in it.
    const seen = (await queries.findSchedule(db, cap, schedule))!;
    expect(seen).toMatchObject({ mine: false, captain: true, namesHidden: false });
    expect(seen.players.map(({ name, canAdd }) => [name, canAdd])).toEqual([
      ["Olive", false],
      ["Gus", true],
    ]);
    expect(await queries.addToTeam(db, olive, schedule, row)).toBe(false);
    expect(await queries.addToTeam(db, cap, schedule, row)).toBeTruthy();
    expect(await queries.addToTeam(db, cap, schedule, row)).toBeTruthy();
    expect(names(await queries.findSchedule(db, gus, next))).toEqual(["Olive", "Gus"]);
    expect((await queries.findTeam(db, cap, team))!.members.map(({ name }) => name)).toEqual([
      "Cap",
      "Gus",
      "Olive",
    ]);
  }));

test("the captain says no to someone new, who then cannot come back with the link", () =>
  withTestDb(async (db) => {
    const { cap, olive, gus, sam, schedule, secret } = await setUp(db);
    await queries.joinWithGroupLink(db, gus, secret);
    await queries.joinWithGroupLink(db, sam, secret);
    const row = (await rowOf(db, schedule, gus))!.id;
    expect(await queries.removePlayer(db, sam, schedule, row)).toBe(false);
    expect(await queries.removePlayer(db, cap, schedule, row)).toBe(true);
    expect(await queries.findGroupLink(db, gus, secret)).toEqual({ kind: "removed", createdBy: "Aces" });
    expect(await queries.joinWithGroupLink(db, gus, secret)).toEqual({ refused: "removed" });

    // Once someone has a yes, only the person who made the session removes them.
    const other = (await rowOf(db, schedule, sam))!.id;
    await queries.sayYes(db, olive, schedule, other, false);
    expect(await queries.removePlayer(db, cap, schedule, other)).toBe(false);
    expect(await queries.removePlayer(db, olive, schedule, other)).toBe(true);
  }));

test("someone who waits can change the answer, and still waits after it", () =>
  withTestDb(async (db) => {
    const { gus, schedule, secret } = await setUp(db);
    await queries.joinWithGroupLink(db, gus, secret);
    await queries.answerSchedule(db, gus, schedule, "declined");
    expect((await queries.findSchedule(db, gus, schedule))!.namesHidden).toBe(true);
    await queries.joinWithGroupLink(db, gus, secret);
    expect(await rowOf(db, schedule, gus)).toMatchObject({ status: "confirmed", waitsForYes: true });
  }));

test("a name that was typed is not shown to someone new, not even as a question", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule, secret } = await setUp(db);
    await queries.addConfirmedName(db, olive, schedule, "Gus");
    expect(await queries.joinWithGroupLink(db, gus, secret)).toMatchObject({ scheduleId: schedule });
    expect(await rowOf(db, schedule, gus)).toMatchObject({ waitsForYes: true, guestName: null });
  }));

test("someone whom the maker invited by email needs no other yes", () =>
  withTestDb(async (db) => {
    const { cap, olive, gus, schedule } = await setUp(db);
    await queries.invite(db, olive, schedule, { name: "Gus", email: "gus@example.com", timeZone });
    expect(names(await queries.findSchedule(db, gus, schedule))).toEqual(["Olive", "Gus"]);
    // The captain cannot find out if an address has an account before that person answers.
    const added = async () => (await queries.findSchedule(db, cap, schedule))!.players[1]!.canAdd;
    expect(await added()).toBe(false);
    expect(await queries.addToTeam(db, cap, schedule, (await rowOf(db, schedule, gus))!.id)).toBe(false);
    await queries.answerSchedule(db, gus, schedule, "confirmed");
    expect(await added()).toBe(true);
  }));

test("the email about a new place holds no names while the person waits for a yes", () =>
  withTestDb(async (db) => {
    const { cap, gus, schedule, secret } = await setUp(db);
    await queries.joinWithGroupLink(db, cap, secret);
    await queries.joinWithGroupLink(db, gus, secret);
    const { movedUp } = await queries.notingMoves(db, schedule, (tx) =>
      queries.answerSchedule(tx, cap, schedule, "declined"),
    );
    const details = await queries.detailsFor(db, { id: movedUp[0]!, scheduleId: schedule });
    expect(details!.players.find(({ me }) => me)!.name).toBe("Gus");
    expect(details!.createdBy).toBe("Aces");
    expect(JSON.stringify(details)).not.toMatch(/Olive|Cap/);
  }));

test("the maker gets one email while people wait, and the next one after an answer", () =>
  withTestDb(async (db) => {
    const { cap, olive, gus, sam, schedule, secret } = await setUp(db);
    const join = (person: string) => queries.joinWithGroupLink(db, person, secret);
    const idOf = async (person: string) => (await rowOf(db, schedule, person))!.id;
    expect(await join(gus)).toEqual({ scheduleId: schedule, firstToWait: await idOf(gus) });
    expect(await queries.noteWaiting(db, await idOf(gus))).toEqual({
      scheduleId: schedule,
      email: "olive@example.com",
      timeZone,
      beginTimestamp: begin,
      name: "Gus",
      team: "Aces",
    });
    // Not for the same person again, the next one who waits, or someone who needs no yes.
    for (const person of [gus, sam, cap]) expect(await join(person)).toEqual({ scheduleId: schedule });

    await queries.sayYes(db, olive, schedule, (await rowOf(db, schedule, gus))!.id, false);
    await queries.removePlayer(db, olive, schedule, (await rowOf(db, schedule, sam))!.id);
    const ana = await addUser(db, "Ana");
    expect(await join(ana)).toEqual({ scheduleId: schedule, firstToWait: await idOf(ana) });

    for (let i = 1; i < queries.waitsEmailsPerSession; i++)
      expect(await queries.noteWaiting(db, await idOf(gus))).not.toBeNull();
    expect(await queries.noteWaiting(db, await idOf(gus))).toBeNull();
  }));

test("only people on a team see it and make sessions for it, and only the captain changes it", () =>
  withTestDb(async (db) => {
    const { cap, olive, gus, team } = await setUp(db);
    expect(await queries.addSchedule(db, gus, { ...input, teamId: team })).toBeNull();
    expect(await queries.findTeam(db, gus, team)).toBeNull();
    expect(await queries.listTeams(db, gus)).toEqual([]);
    expect(await queries.listTeams(db, olive)).toEqual([{ id: team, name: "Aces", mine: false }]);
    expect(await queries.listTeams(db, cap)).toEqual([{ id: team, name: "Aces", mine: true }]);

    const seen = (await queries.findTeam(db, olive, team))!;
    expect(seen).toMatchObject({ name: "Aces", mine: false, waiting: [] });
    expect(JSON.stringify(seen)).not.toContain("@");
    const member = seen.members.find(({ name }) => name === "Olive")!.id;
    for (const other of [olive, gus]) {
      expect(await queries.renameTeam(db, other, team, "Mine")).toBe(false);
      expect(await queries.removeMember(db, other, team, member)).toBe(false);
    }
    expect(await queries.renameTeam(db, cap, team, "Kings")).toBe(true);
    const captain = seen.members.find(({ name }) => name === "Cap")!.id;
    expect(await queries.removeMember(db, cap, team, captain)).toBe(false);
    expect(await queries.removeMember(db, cap, team, member)).toBe(true);
    expect(await queries.listTeams(db, olive)).toEqual([]);
  }));

test("the captain sees who waits, in the sessions to come of the team", () =>
  withTestDb(async (db) => {
    const { cap, olive, gus, team, schedule, secret } = await setUp(db);
    await queries.joinWithGroupLink(db, gus, secret);
    const waiting = [{ scheduleId: schedule, beginTimestamp: begin, names: ["Gus"] }];
    expect((await queries.findTeam(db, cap, team))!.waiting).toEqual(waiting);
    expect((await queries.findTeam(db, olive, team))!.waiting).toEqual([]);
    expect((await queries.findTeam(db, cap, team, begin))!.waiting).toEqual([]);
  }));

test("a session changes its team only to one of its maker, and without a team nobody waits", () =>
  withTestDb(async (db) => {
    const { cap, olive, gus, team, schedule, secret } = await setUp(db);
    const other = await queries.addTeam(db, gus, "Others");
    expect(await queries.updateSchedule(db, olive, schedule, { ...input, teamId: other })).toBe(false);
    // Olive is off the team, but the session keeps it.
    const member = (await queries.findTeam(db, cap, team))!.members.find(({ name }) => name === "Olive")!;
    await queries.removeMember(db, cap, team, member.id);
    await queries.joinWithGroupLink(db, gus, secret);
    expect(await queries.updateSchedule(db, olive, schedule, { ...input, teamId: team })).toBe(true);
    expect((await queries.findSchedule(db, gus, schedule))!.namesHidden).toBe(true);

    expect(await queries.updateSchedule(db, olive, schedule, { ...input, teamId: null })).toBe(true);
    expect(await queries.findSchedule(db, gus, schedule)).toMatchObject({ namesHidden: false, team: null });
    expect(await queries.findSchedule(db, cap, schedule)).toBeNull();
  }));
