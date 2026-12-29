import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { withAnswer } from "../lib/places.ts";
import { withTestDb } from "../tests/test-db.ts";
import * as queries from "./queries.ts";
import { confirmations, courtLocations, reservations, schedules, users } from "./schema.ts";
import { scenarios, seed } from "./seed.ts";

type Db = queries.Db;

const begin = new Date("2030-01-01T10:00:00Z");
const later = new Date("2030-01-02T10:00:00Z");

async function addUser(db: Db, name: string) {
  const [user] = await db
    .insert(users)
    .values({ name, email: `${name}@example.com`.toLowerCase() })
    .returning();
  return user!.id;
}

/** Olive books a court and plays with Gus, who has not answered. Sam has an account and nothing else. */
async function setUp(db: Db) {
  const olive = await addUser(db, "Olive");
  const gus = await addUser(db, "Gus");
  const sam = await addUser(db, "Sam");
  await queries.addCourt(db, olive, { name: "Made-up Park", address: null, notes: null });
  const [found] = await queries.listCourts(db, olive);
  const court = found!.id;
  const schedule = await queries.addSchedule(db, olive, { beginTimestamp: begin, court: booked(court) });
  await db.insert(confirmations).values({ scheduleId: schedule, playerId: gus, status: "invited" });
  return { olive, gus, sam, court, schedule };
}

const booked = (courtLocationId: string, from = begin, until = later) =>
  ({ kind: "booked", courtLocationId, beginTimestamp: from, endTimestamp: until }) as const;
const needed = { kind: "needed" } as const;

const everything = async (db: Db) => ({
  courts: await db.select().from(courtLocations),
  reservations: await db.select().from(reservations),
  schedules: await db.select().from(schedules),
  confirmations: await db.select().from(confirmations),
});

test("a new schedule has its maker as a confirmed player, and its court", () =>
  withTestDb(async (db) => {
    const { olive, court } = await setUp(db);
    const [schedule] = await queries.listSchedules(db, olive, "myUpcoming");
    expect(schedule).toMatchObject({
      beginTimestamp: begin,
      endTimestamp: null,
      mine: true,
      createdBy: "Olive",
      court: {
        kind: "booked",
        id: court,
        name: "Made-up Park",
        address: null,
        beginTimestamp: begin,
        endTimestamp: later,
        bookedBy: { name: "Olive", me: true, organizer: true },
      },
    });
    expect(schedule!.players).toContainEqual(
      expect.objectContaining({ name: "Olive", me: true, status: "confirmed" }),
    );
  }));

test("the people on a schedule see it, its court and each other's names", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    for (const person of [olive, gus]) {
      const found = await queries.findSchedule(db, person, schedule);
      expect(found!.court).toMatchObject({ kind: "booked", name: "Made-up Park" });
      expect(found!.players.map(({ name, status }) => [name, status])).toEqual([
        ["Olive", "confirmed"],
        ["Gus", "invited"],
      ]);
      expect(await queries.listSchedules(db, person, "myUpcoming")).toEqual([found]);
    }
  }));

test("a session says who booked its court, also when that is not its maker", () =>
  withTestDb(async (db) => {
    const { gus, sam, schedule } = await setUp(db);
    const bookedBy = async () => {
      const { court } = (await queries.findSchedule(db, gus, schedule))!;
      return court.kind === "booked" && court.bookedBy;
    };
    expect(await bookedBy()).toEqual({ name: "Olive", me: false, organizer: true });
    // The app saves the maker today, but the old one may have saved someone else.
    await db.update(reservations).set({ byUserId: sam });
    expect(await bookedBy()).toEqual({ name: "Sam", me: false, organizer: false });
    await db.update(reservations).set({ byUserId: gus });
    expect(await bookedBy()).toEqual({ name: "Gus", me: true, organizer: false });
  }));

test("the page shows an answer in the order that the server gives after it", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    await queries.addConfirmedName(db, olive, schedule, "Zed");
    await db.insert(confirmations).values([
      { scheduleId: schedule, guestName: "Ana", status: "invited" },
      { scheduleId: schedule, guestName: "Zoe", status: "declined" },
    ]);
    const read = async () => (await queries.findSchedule(db, gus, schedule))!.players;
    const list = (players: Awaited<ReturnType<typeof read>>) =>
      players.map(({ name, status }) => [name, status]);
    for (const answer of ["declined", "confirmed", "declined"] as const) {
      const atOnce = list(withAnswer(await read(), answer));
      await queries.answerSchedule(db, gus, schedule, answer);
      expect(list(await read())).toEqual(atOnce);
      expect(atOnce).toEqual([
        ["Olive", "confirmed"],
        ["Zed", "confirmed"],
        ["Gus", answer],
        ["Ana", "invited"],
        ["Zoe", "declined"],
      ]);
    }
  }));

test("no page data holds an email address", () =>
  withTestDb(async (db) => {
    const { gus, schedule, court } = await setUp(db);
    const seen = JSON.stringify([
      await queries.findSchedule(db, gus, schedule),
      await queries.listSchedules(db, gus, "myUpcoming"),
      await queries.findCourt(db, gus, court),
      await queries.listCourts(db, gus),
    ]);
    expect(seen).toContain("Olive");
    expect(seen).not.toContain("@");
  }));

test("someone who does not take part sees the court, but no schedule", () =>
  withTestDb(async (db) => {
    const { sam, court, schedule } = await setUp(db);
    expect(await queries.findSchedule(db, sam, schedule)).toBeNull();
    expect(await queries.listSchedules(db, sam, "myUpcoming")).toEqual([]);
    expect(await queries.findCourt(db, sam, court)).toMatchObject({ addedBy: "Olive", mine: false });
  }));

test("a player and an outsider change and delete nothing", () =>
  withTestDb(async (db) => {
    const { gus, sam, court, schedule } = await setUp(db);
    const before = await everything(db);
    for (const person of [gus, sam]) {
      const results = [
        await queries.updateCourt(db, person, court, { name: "X", address: null, notes: null }),
        await queries.deleteCourt(db, person, court),
        await queries.updateSchedule(db, person, schedule, {
          beginTimestamp: later,
          court: booked(court, later, later),
        }),
        await queries.updateSchedule(db, person, schedule, { beginTimestamp: later, court: needed }),
        await queries.deleteSchedule(db, person, schedule),
      ];
      expect(results).toEqual(results.map(() => false));
    }
    expect(await queries.answerSchedule(db, sam, schedule, "confirmed")).toBe(false);
    expect(await everything(db)).toEqual(before);
  }));

test("the owner changes and deletes, and the reservation goes with the schedule", () =>
  withTestDb(async (db) => {
    const { olive, court, schedule } = await setUp(db);
    expect(await queries.updateCourt(db, olive, court, { name: "New", address: "1 Road", notes: null })).toBe(
      true,
    );
    expect(await queries.findCourt(db, olive, court)).toMatchObject({ name: "New", address: "1 Road" });
    const change = { beginTimestamp: later, endTimestamp: later, court: booked(court) };
    expect(await queries.updateSchedule(db, olive, schedule, change)).toBe(true);
    // The two times stay apart: a new time of the session does not move the reservation.
    expect(await queries.findSchedule(db, olive, schedule)).toMatchObject({
      beginTimestamp: later,
      endTimestamp: later,
      court: { beginTimestamp: begin },
    });

    expect(await queries.deleteCourt(db, olive, court), "a booked court stays").toBe(false);
    expect(await queries.deleteSchedule(db, olive, schedule)).toBe(true);
    expect(await queries.deleteCourt(db, olive, court)).toBe(true);
    expect(await everything(db)).toEqual({ courts: [], reservations: [], schedules: [], confirmations: [] });
  }));

test("the court goes from booked to a walk-on to none, and back", () =>
  withTestDb(async (db) => {
    const { olive, court, schedule } = await setUp(db);
    const [first] = await db.select().from(reservations);
    const save = async (choice: queries.CourtChoice) => {
      await queries.updateSchedule(db, olive, schedule, { beginTimestamp: begin, court: choice });
      return {
        court: (await queries.findSchedule(db, olive, schedule))!.court,
        reservations: await db.select().from(reservations),
      };
    };
    const moved = await save(booked(court, later, later));
    expect(moved.reservations, "the same reservation, with new times").toEqual([
      { ...first, beginTimestamp: later, endTimestamp: later },
    ]);
    expect(await save({ kind: "walkOn", courtLocationId: court })).toEqual({
      court: { kind: "walkOn", id: court, name: "Made-up Park", address: null },
      reservations: [],
    });
    expect(await queries.deleteCourt(db, olive, court), "a court for a walk-on stays").toBe(false);
    expect(await queries.findCourt(db, olive, court)).toMatchObject({ used: true });
    expect(await save(needed)).toEqual({ court: needed, reservations: [] });
    expect((await save(booked(court))).court).toMatchObject({ kind: "booked", beginTimestamp: begin });
  }));

test("a reservation that two schedules use stays until the last one lets it go", () =>
  withTestDb(async (db) => {
    const { olive, court, schedule } = await setUp(db);
    const [reservation] = await db.select().from(reservations);
    // The old app could do this.
    const other = await queries.addSchedule(db, olive, { beginTimestamp: later, court: needed });
    await db.update(schedules).set({ reservationId: reservation!.id }).where(eq(schedules.id, other));
    expect(await queries.deleteSchedule(db, olive, schedule)).toBe(true);
    expect((await queries.findSchedule(db, olive, other))!.court).toMatchObject({
      kind: "booked",
      id: court,
    });
    await queries.updateSchedule(db, olive, other, { beginTimestamp: later, court: needed });
    expect(await db.select().from(reservations)).toEqual([]);
  }));

test("nobody changes or deletes another person's reservation through their own schedule", () =>
  withTestDb(async (db) => {
    const { sam, court } = await setUp(db);
    const [reservation] = await db.select().from(reservations);
    const own = await queries.addSchedule(db, sam, { beginTimestamp: begin, court: needed });
    const attach = () =>
      db.update(schedules).set({ reservationId: reservation!.id }).where(eq(schedules.id, own));
    // No page can do this, but the old app could.
    await attach();
    await queries.updateSchedule(db, sam, own, { beginTimestamp: begin, court: booked(court, later) });
    expect(await db.select().from(reservations)).toHaveLength(2);
    await attach();
    await queries.deleteSchedule(db, sam, own);
    expect(await db.select().from(reservations)).toContainEqual(reservation);
  }));

test("a player answers only for themselves, and can change the answer", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule } = await setUp(db);
    expect(await queries.answerSchedule(db, olive, schedule, "confirmed")).toBe(true);
    const gusSaid = async () =>
      (await queries.findSchedule(db, gus, schedule))!.players.find((player) => player.me)!.status;
    expect(await gusSaid()).toBe("invited");
    expect(await queries.answerSchedule(db, gus, schedule, "confirmed")).toBe(true);
    expect(await gusSaid()).toBe("confirmed");
    await queries.answerSchedule(db, gus, schedule, "declined");
    expect(await gusSaid()).toBe("declined");
  }));

test("upcoming reaches back to last Sunday, and past starts at its time", () =>
  withTestDb(async (db) => {
    const { olive } = await setUp(db);
    const hours = (count: number) => new Date(begin.getTime() + count * 60 * 60 * 1000);
    const count = async (filter: queries.ScheduleFilter, now: Date) =>
      (await queries.listSchedules(db, olive, filter, now)).length;
    expect([await count("myUpcoming", hours(-1)), await count("myPast", hours(-1))]).toEqual([1, 0]);
    expect([await count("myUpcoming", hours(7 * 24)), await count("myPast", hours(7 * 24))]).toEqual([1, 1]);
    expect([await count("myUpcoming", hours(9 * 24)), await count("myPast", hours(9 * 24))]).toEqual([0, 1]);
  }));

test("the sample data can be added twice", () =>
  withTestDb(async (db) => {
    await seed(db);
    const first = await everything(db);
    await seed(db);
    expect(await everything(db)).toEqual(first);
    expect(await queries.listUsers(db)).toHaveLength(scenarios.length);
  }));
