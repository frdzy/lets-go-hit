import { expect, test } from "vitest";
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
  const [court] = await queries.listCourts(db, olive);
  await queries.addReservation(db, olive, {
    beginTimestamp: begin,
    endTimestamp: later,
    courtLocationId: court!.id,
  });
  const [reservation] = await queries.listReservations(db, olive);
  const [schedule] = await db.select().from(schedules);
  await db.insert(confirmations).values({ scheduleId: schedule!.id, playerId: gus, status: "invited" });
  return { olive, gus, sam, court: court!.id, reservation: reservation!.id, schedule: schedule!.id };
}

const everything = async (db: Db) => ({
  courts: await db.select().from(courtLocations),
  reservations: await db.select().from(reservations),
  schedules: await db.select().from(schedules),
  confirmations: await db.select().from(confirmations),
});

test("a new reservation gets a schedule, with its maker as a confirmed player", () =>
  withTestDb(async (db) => {
    const { olive } = await setUp(db);
    const [schedule] = await queries.listSchedules(db, olive, "myUpcoming");
    expect(schedule).toMatchObject({ beginTimestamp: begin, mine: true, createdBy: "Olive" });
    expect(schedule!.reservation).toMatchObject({ court: "Made-up Park", beginTimestamp: begin });
    expect(schedule!.players).toContainEqual(
      expect.objectContaining({ name: "Olive", me: true, status: "confirmed" }),
    );
  }));

test("the people on a schedule see it, its reservation and each other's names", () =>
  withTestDb(async (db) => {
    const { olive, gus, schedule, reservation } = await setUp(db);
    for (const person of [olive, gus]) {
      const found = await queries.findSchedule(db, person, schedule);
      expect(found!.players.map(({ name, status }) => [name, status])).toEqual([
        ["Olive", "confirmed"],
        ["Gus", "invited"],
      ]);
      expect(await queries.listSchedules(db, person, "myUpcoming")).toEqual([found]);
      expect(await queries.findReservation(db, person, reservation)).toMatchObject({
        byUser: "Olive",
        mine: person === olive,
      });
    }
  }));

test("no page data holds an email address", () =>
  withTestDb(async (db) => {
    const { gus, schedule, reservation, court } = await setUp(db);
    const seen = JSON.stringify([
      await queries.findSchedule(db, gus, schedule),
      await queries.listSchedules(db, gus, "myUpcoming"),
      await queries.findReservation(db, gus, reservation),
      await queries.findCourt(db, gus, court),
      await queries.listCourts(db, gus),
    ]);
    expect(seen).toContain("Olive");
    expect(seen).not.toContain("@");
  }));

test("someone who does not take part sees the court, but no schedule or reservation", () =>
  withTestDb(async (db) => {
    const { sam, court, schedule, reservation } = await setUp(db);
    expect(await queries.findSchedule(db, sam, schedule)).toBeNull();
    expect(await queries.findReservation(db, sam, reservation)).toBeNull();
    expect(await queries.listSchedules(db, sam, "myUpcoming")).toEqual([]);
    expect(await queries.listReservations(db, sam)).toEqual([]);
    expect(await queries.listOpenReservations(db, sam)).toEqual([]);
    expect(await queries.findCourt(db, sam, court)).toMatchObject({ addedBy: "Olive", mine: false });
  }));

test("a player and an outsider change and delete nothing", () =>
  withTestDb(async (db) => {
    const { gus, sam, court, schedule, reservation } = await setUp(db);
    const before = await everything(db);
    for (const person of [gus, sam]) {
      const results = [
        await queries.updateCourt(db, person, court, { name: "X", address: null, notes: null }),
        await queries.deleteCourt(db, person, court),
        await queries.updateReservation(db, person, reservation, {
          beginTimestamp: later,
          endTimestamp: later,
          courtLocationId: court,
        }),
        await queries.deleteReservation(db, person, reservation),
        await queries.updateSchedule(db, person, schedule, { beginTimestamp: later, reservationId: null }),
        await queries.deleteSchedule(db, person, schedule),
      ];
      expect(results).toEqual(results.map(() => false));
    }
    expect(await queries.answerSchedule(db, sam, schedule, "confirmed")).toBe(false);
    expect(await everything(db)).toEqual(before);
  }));

test("the owner changes and deletes", () =>
  withTestDb(async (db) => {
    const { olive, court, schedule, reservation } = await setUp(db);
    expect(await queries.updateCourt(db, olive, court, { name: "New", address: "1 Road", notes: null })).toBe(
      true,
    );
    expect(await queries.findCourt(db, olive, court)).toMatchObject({ name: "New", address: "1 Road" });
    // The form sends the same reservation again when only the time changes.
    expect(
      await queries.updateSchedule(db, olive, schedule, {
        beginTimestamp: later,
        reservationId: reservation,
      }),
    ).toBe(true);
    expect(await queries.findSchedule(db, olive, schedule)).toMatchObject({ beginTimestamp: later });

    expect(await queries.deleteCourt(db, olive, court), "a booked court stays").toBe(false);
    expect(await queries.deleteReservation(db, olive, reservation)).toBe(true);
    expect((await queries.findSchedule(db, olive, schedule))!.reservation).toBeNull();
    expect(await queries.deleteSchedule(db, olive, schedule)).toBe(true);
    expect(await queries.deleteCourt(db, olive, court)).toBe(true);
    expect(await everything(db)).toEqual({ courts: [], reservations: [], schedules: [], confirmations: [] });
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

test("nobody can attach another person's reservation to a schedule", () =>
  withTestDb(async (db) => {
    const { sam, reservation } = await setUp(db);
    expect(await queries.addSchedule(db, sam, { beginTimestamp: begin, reservationId: reservation })).toBe(
      false,
    );
    expect(await queries.addSchedule(db, sam, { beginTimestamp: begin, reservationId: null })).toBe(true);
    const [own] = await queries.listSchedules(db, sam, "myUpcoming");
    expect(
      await queries.updateSchedule(db, sam, own!.id, { beginTimestamp: begin, reservationId: reservation }),
    ).toBe(false);
    expect(await queries.findReservation(db, sam, reservation)).toBeNull();
  }));

test("a reservation is open until a schedule uses it", () =>
  withTestDb(async (db) => {
    const { olive, schedule, reservation } = await setUp(db);
    expect(await queries.listOpenReservations(db, olive)).toEqual([]);
    await queries.updateSchedule(db, olive, schedule, { beginTimestamp: begin, reservationId: null });
    expect((await queries.listOpenReservations(db, olive)).map(({ id }) => id)).toEqual([reservation]);
  }));

test("upcoming keeps a schedule for one more day, and past starts at its time", () =>
  withTestDb(async (db) => {
    const { olive } = await setUp(db);
    const hours = (count: number) => new Date(begin.getTime() + count * 60 * 60 * 1000);
    const count = async (filter: queries.ScheduleFilter, now: Date) =>
      (await queries.listSchedules(db, olive, filter, now)).length;
    expect([await count("myUpcoming", hours(-1)), await count("myPast", hours(-1))]).toEqual([1, 0]);
    expect([await count("myUpcoming", hours(23)), await count("myPast", hours(23))]).toEqual([1, 1]);
    expect([await count("myUpcoming", hours(25)), await count("myPast", hours(25))]).toEqual([0, 1]);
  }));

test("the sample data can be added twice", () =>
  withTestDb(async (db) => {
    await seed(db);
    const first = await everything(db);
    await seed(db);
    expect(await everything(db)).toEqual(first);
    expect(await queries.listUsers(db)).toHaveLength(scenarios.length);
  }));
