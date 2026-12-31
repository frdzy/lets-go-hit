import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { withTestDb } from "../tests/test-db.ts";
import * as queries from "./queries.ts";
import { users, whatsappPeople } from "./schema.ts";

type Db = queries.Db;
const begin = new Date("2100-01-01T18:00:00Z");
const timeZone = "America/New_York";
const input = { beginTimestamp: begin, court: { kind: "needed" as const }, format: "singles" as const };

const addUser = async (db: Db, name: string) =>
  (
    await db
      .insert(users)
      .values({ name, email: `${name.toLowerCase()}@example.com` })
      .returning()
  )[0]!.id;

async function makeLink(db: Db, by: string, schedule: string) {
  const made = await queries.makeGroupLink(db, by, schedule, timeZone);
  if (!made || "refused" in made) throw new Error(`Refused: ${JSON.stringify(made)}`);
  return made.secret;
}

const nia = { phone: "14155550123", metaUserId: "US.1", name: "Nia" };
const hidden = { phone: null, metaUserId: "US.2", name: "Hidden" };

async function join(db: Db, writer: queries.Writer, secret: string) {
  const joined = await queries.joinOnWhatsApp(db, await queries.knowWriter(db, writer), secret);
  if ("refused" in joined) throw new Error(`Refused: ${joined.refused}`);
  return joined;
}

/** Cap leads the team. Olive is on it and makes a session. Gus has an account and nothing else. */
async function setUp(db: Db) {
  const cap = await addUser(db, "Cap");
  const olive = await addUser(db, "Olive");
  const gus = await addUser(db, "Gus");
  const team = await queries.addTeam(db, cap, "Aces");
  const first = (await queries.addSchedule(db, cap, { ...input, teamId: team }))!;
  await queries.joinWithGroupLink(db, olive, await makeLink(db, cap, first));
  const player = (await queries.findSchedule(db, cap, first))!.players.find(({ name }) => name === "Olive")!;
  await queries.addToTeam(db, cap, first, player.id);
  const schedule = (await queries.addSchedule(db, olive, { ...input, teamId: team }))!;
  return { cap, olive, gus, team, schedule, secret: await makeLink(db, olive, schedule) };
}

test("a number on the captain's list needs no yes, and has the captain's name for it", () =>
  withTestDb(async (db) => {
    const { cap, olive, team, schedule, secret } = await setUp(db);
    expect(await queries.addPhone(db, cap, team, { name: "Nia from work", phone: nia.phone })).toEqual([]);
    const { id, firstToWait } = await join(db, nia, secret);
    expect(firstToWait).toBeUndefined();
    const details = (await queries.detailsFor(db, { id, scheduleId: schedule }))!;
    expect(details).toMatchObject({ namesHidden: false, createdBy: "Olive" });
    expect(details.players.map(({ name, me }) => [name, me])).toEqual([
      ["Olive", false],
      ["Nia from work", true],
    ]);
    const seen = (await queries.findSchedule(db, olive, schedule))!;
    expect(seen.players[1]).toMatchObject({ waits: false, canAdd: false, phone: null });
  }));

test("a new number is in line, and gets no names before a yes for that session", () =>
  withTestDb(async (db) => {
    const { cap, olive, gus, team, schedule, secret } = await setUp(db);
    const { id, firstToWait } = await join(db, nia, secret);
    expect(firstToWait).toBe(id);
    expect(await queries.noteWaiting(db, id)).toMatchObject({ email: "olive@example.com", name: "Nia" });
    const read = async () => (await queries.detailsFor(db, { id, scheduleId: schedule }))!;
    expect(await read()).toMatchObject({ namesHidden: true, createdBy: "Aces" });
    expect(JSON.stringify(await read())).not.toMatch(/Olive|Cap/);

    // The one who made the session and the captain see the number, to know who this is.
    const phoneFor = async (person: string) =>
      (await queries.findSchedule(db, person, schedule))!.players.find((player) => player.id === id)!.phone;
    expect(await phoneFor(olive)).toBe(nia.phone);
    expect(await phoneFor(cap)).toBe(nia.phone);
    expect((await queries.findTeam(db, cap, team))!.waiting).toEqual([
      { scheduleId: schedule, beginTimestamp: begin, names: ["Nia"] },
    ]);

    expect(await queries.sayYes(db, gus, schedule, id, false)).toBe(false);
    expect(await queries.sayYes(db, olive, schedule, id, true)).toBe(false);
    expect(await queries.sayYes(db, olive, schedule, id, false)).toEqual([id]);
    expect(await queries.sayYes(db, cap, schedule, id, false)).toEqual([]);
    expect(await read()).toMatchObject({ namesHidden: false, createdBy: "Olive" });
    expect(await phoneFor(olive)).toBeNull();

    const next = (await queries.addSchedule(db, olive, { ...input, teamId: team }))!;
    expect((await join(db, nia, await makeLink(db, olive, next))).firstToWait).toBeDefined();
  }));

test("another player sees neither the number nor the names of those on WhatsApp too early", () =>
  withTestDb(async (db) => {
    const { cap, gus, schedule, secret } = await setUp(db);
    await join(db, nia, secret);
    await queries.joinWithGroupLink(db, gus, secret);
    const before = JSON.stringify(await queries.findSchedule(db, gus, schedule));
    for (const secret of ["Nia", nia.phone]) expect(before).not.toContain(secret);
    const row = (await queries.findSchedule(db, cap, schedule))!.players.find(({ name }) => name === "Gus")!;
    await queries.sayYes(db, cap, schedule, row.id, false);
    const seen = JSON.stringify(await queries.findSchedule(db, gus, schedule));
    expect(seen).toContain("Nia");
    expect(seen).not.toContain(nia.phone);
  }));

test("the captain adds a new number to the team, also one that is hidden", () =>
  withTestDb(async (db) => {
    const { cap, olive, team, schedule, secret } = await setUp(db);
    const other = (await queries.addSchedule(db, olive, { ...input, teamId: team }))!;
    const otherSecret = await makeLink(db, olive, other);
    for (const writer of [nia, hidden]) {
      const here = await join(db, writer, secret);
      const there = await join(db, writer, otherSecret);
      // It ends the wait in each session of the team.
      expect(((await queries.sayYes(db, cap, schedule, here.id, true)) || []).sort()).toEqual(
        [here.id, there.id].sort(),
      );
      const next = (await queries.addSchedule(db, olive, { ...input, teamId: team }))!;
      expect((await join(db, writer, await makeLink(db, olive, next))).firstToWait).toBeUndefined();
    }
    expect((await queries.findTeam(db, cap, team))!.phones.map(({ name, phone }) => [name, phone])).toEqual([
      ["Hidden", null],
      ["Nia", nia.phone],
    ]);
  }));

test("a number that the captain adds later ends the wait", () =>
  withTestDb(async (db) => {
    const { cap, team, secret } = await setUp(db);
    const { id } = await join(db, nia, secret);
    expect(await queries.addPhone(db, cap, team, { name: "Nia", phone: nia.phone })).toEqual([id]);
  }));

test("only the captain changes the list and sees the numbers on it", () =>
  withTestDb(async (db) => {
    const { cap, olive, gus, team } = await setUp(db);
    const person = { name: "Nia", phone: nia.phone };
    for (const other of [olive, gus]) expect(await queries.addPhone(db, other, team, person)).toBe(false);
    await queries.addPhone(db, cap, team, person);
    await queries.addPhone(db, cap, team, { ...person, name: "Nia K" });
    const [entry, ...rest] = (await queries.findTeam(db, cap, team))!.phones;
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({ name: "Nia K", phone: nia.phone });
    expect((await queries.findTeam(db, olive, team))!.phones).toEqual([{ ...entry, phone: null }]);
    for (const other of [olive, gus])
      expect(await queries.removePhone(db, other, team, entry!.id)).toBe(false);
    const others = await queries.addTeam(db, gus, "Others");
    expect(await queries.removePhone(db, gus, others, entry!.id)).toBe(false);
    expect(await queries.removePhone(db, cap, team, entry!.id)).toBe(true);
  }));

test("someone changes the answer in the chat, only for themselves, until the session begins", () =>
  withTestDb(async (db) => {
    const { schedule, secret } = await setUp(db);
    const { id } = await join(db, nia, secret);
    const me = (await queries.knowWriter(db, nia)).id;
    const someone = (await queries.knowWriter(db, hidden)).id;
    expect(await queries.answerOnWhatsApp(db, someone, schedule, "declined")).toBeNull();
    expect(await queries.answerOnWhatsApp(db, me, schedule, "declined", begin)).toBeNull();
    expect(await queries.nextOnWhatsApp(db, me)).toBe(id);
    expect(await queries.answerOnWhatsApp(db, me, schedule, "declined")).toBe(id);
    expect(await queries.nextOnWhatsApp(db, me)).toBeNull();
    // The link works again, for the same player, who still waits.
    expect(await join(db, nia, secret)).toEqual({ scheduleId: schedule, id });
    expect((await queries.detailsFor(db, { id, scheduleId: schedule }))!.namesHidden).toBe(true);
  }));

test("after a no, the link does not work for that person", () =>
  withTestDb(async (db) => {
    const { cap, schedule, secret } = await setUp(db);
    const { id } = await join(db, nia, secret);
    expect(await queries.removePlayer(db, cap, schedule, id)).toBe(true);
    const person = await queries.knowWriter(db, nia);
    expect(await queries.joinOnWhatsApp(db, person, secret)).toEqual({ refused: "removed" });
    expect(await queries.joinOnWhatsApp(db, person, "wrong")).toEqual({ refused: "gone" });
    expect(await queries.joinOnWhatsApp(db, person, secret, begin)).toEqual({ refused: "gone" });
  }));

test("an account with the same name does not take the place of someone on WhatsApp", () =>
  withTestDb(async (db) => {
    const { cap, team, schedule, secret } = await setUp(db);
    await queries.addPhone(db, cap, team, { name: "Cap", phone: nia.phone });
    await join(db, nia, secret);
    expect(await queries.joinWithGroupLink(db, cap, secret)).toEqual({ scheduleId: schedule });
  }));

test("a session without a team needs no yes", () =>
  withTestDb(async (db) => {
    const { olive } = await setUp(db);
    const schedule = await queries.addSchedule(db, olive, input);
    const { id, firstToWait } = await join(db, nia, await makeLink(db, olive, schedule));
    expect(firstToWait).toBeUndefined();
    expect((await queries.detailsFor(db, { id, scheduleId: schedule }))!.namesHidden).toBe(false);
  }));

test("one person stays one person, and a number that moved on is someone else", () =>
  withTestDb(async (db) => {
    const first = await queries.knowWriter(db, { ...nia, metaUserId: null });
    expect((await queries.knowWriter(db, nia)).id).toBe(first.id);
    // Hidden now, but the app still knows the number.
    expect(await queries.knowWriter(db, { ...nia, phone: null, name: "Nia K" })).toMatchObject({
      id: first.id,
      phone: nia.phone,
      name: "Nia K",
    });
    const next = await queries.knowWriter(db, { ...nia, metaUserId: "US.9", name: "New owner" });
    expect(next.id).not.toBe(first.id);
    expect((await queries.knowWriter(db, { ...nia, phone: null })).phone).toBeNull();
  }));

test("the app writes only within a day after the person wrote, and only before the session", () =>
  withTestDb(async (db) => {
    const { schedule, secret } = await setUp(db);
    const { id } = await join(db, nia, secret);
    const player = await queries.whatsappPlayer(db, id);
    expect(player).toEqual({
      id,
      scheduleId: schedule,
      to: { phone: nia.phone, metaUserId: nia.metaUserId },
      timeZone,
      isIn: true,
      canWrite: true,
    });
    expect((await queries.whatsappPlayer(db, id, begin))!.canWrite).toBe(false);
    await db
      .update(whatsappPeople)
      .set({ lastWroteAt: new Date(Date.now() - 25 * 60 * 60 * 1000) })
      .where(eq(whatsappPeople.phone, nia.phone));
    expect((await queries.whatsappPlayer(db, id))!.canWrite).toBe(false);
  }));

test("a message counts once, and again after a failure", () =>
  withTestDb(async (db) => {
    expect(await queries.isNewMessage(db, "wamid.1")).toBe(true);
    expect(await queries.isNewMessage(db, "wamid.1")).toBe(false);
    await queries.forgetMessage(db, "wamid.1");
    expect(await queries.isNewMessage(db, "wamid.1")).toBe(true);
  }));
