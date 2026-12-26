import { and, asc, desc, eq, exists, gt, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { alias } from "drizzle-orm/pg-core";
import { confirmations, courtLocations, reservations, schedules, users } from "./schema.ts";

/**
 * Who can see and change what:
 *
 * - An account: only that person. Others see the name, never the email address.
 * - A court: everyone signed in sees it. Only the person who added it changes it.
 * - A schedule: its creator and its players see it. Only its creator changes it.
 * - A reservation: its owner sees and changes it. The people on a schedule that uses it see it too.
 * - A confirmation: the people on its schedule see it. Only the player changes it.
 *
 * Every query takes the database first, so tests can pass a transaction, and then the person who asks.
 * A change returns false when the record does not exist or is not that person's.
 */
export type Db = NodePgDatabase;

const player = (db: Db, userId: string) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(confirmations)
      .where(and(eq(confirmations.scheduleId, schedules.id), eq(confirmations.playerId, userId))),
  );

const canSeeSchedule = (db: Db, userId: string) =>
  or(eq(schedules.createdByUserId, userId), player(db, userId));

const canSeeReservation = (db: Db, userId: string) =>
  or(
    eq(reservations.byUserId, userId),
    exists(
      db
        .select({ one: sql`1` })
        .from(schedules)
        .where(and(eq(schedules.reservationId, reservations.id), canSeeSchedule(db, userId))),
    ),
  );

const changed = (rows: unknown[]) => rows.length > 0;

/* Accounts */

export const listUsers = (db: Db) => db.select().from(users).orderBy(users.email);

export async function renameUser(db: Db, userId: string, name: string) {
  await db.update(users).set({ name }).where(eq(users.id, userId));
}

/* Courts */

export type CourtInput = { name: string; address: string | null; notes: string | null };

const courtFields = {
  id: courtLocations.id,
  name: courtLocations.name,
  address: courtLocations.address,
  notes: courtLocations.notes,
  addedById: courtLocations.addedById,
  addedBy: users.name,
};

const listAllCourts = (db: Db) =>
  db
    .select(courtFields)
    .from(courtLocations)
    .leftJoin(users, eq(users.id, courtLocations.addedById))
    .$dynamic();

export async function listCourts(db: Db, userId: string) {
  const rows = await listAllCourts(db).orderBy(asc(courtLocations.name), courtLocations.id);
  return rows.map(({ addedById, ...court }) => ({ ...court, mine: addedById === userId }));
}

export async function findCourt(db: Db, userId: string, id: string) {
  const [row] = await listAllCourts(db).where(eq(courtLocations.id, id));
  if (!row) return null;
  const { addedById, ...court } = row;
  return { ...court, mine: addedById === userId, booked: await isBooked(db, id) };
}

/** A court that someone has booked must stay. */
const isBooked = async (db: Db, courtId: string) =>
  (await db.$count(reservations, eq(reservations.courtLocationId, courtId))) > 0;

export async function addCourt(db: Db, userId: string, input: CourtInput) {
  await db.insert(courtLocations).values({ ...input, addedById: userId });
}

const ownCourt = (userId: string, id: string) =>
  and(eq(courtLocations.id, id), eq(courtLocations.addedById, userId));

export const updateCourt = async (db: Db, userId: string, id: string, input: CourtInput) =>
  changed(await db.update(courtLocations).set(input).where(ownCourt(userId, id)).returning());

export async function deleteCourt(db: Db, userId: string, id: string) {
  if (await isBooked(db, id)) return false;
  return changed(await db.delete(courtLocations).where(ownCourt(userId, id)).returning());
}

/* Reservations */

export type ReservationInput = { beginTimestamp: Date; endTimestamp: Date; courtLocationId: string };

const allReservations = (db: Db) =>
  db
    .select({
      id: reservations.id,
      beginTimestamp: reservations.beginTimestamp,
      endTimestamp: reservations.endTimestamp,
      courtLocationId: reservations.courtLocationId,
      court: courtLocations.name,
      byUserId: reservations.byUserId,
      byUser: users.name,
    })
    .from(reservations)
    .innerJoin(courtLocations, eq(courtLocations.id, reservations.courtLocationId))
    .innerJoin(users, eq(users.id, reservations.byUserId))
    .$dynamic();

const withMine =
  (userId: string) =>
  <T extends { byUserId: string }>({ byUserId, ...reservation }: T) => ({
    ...reservation,
    mine: byUserId === userId,
  });

export async function listReservations(db: Db, userId: string) {
  const rows = await allReservations(db)
    .where(eq(reservations.byUserId, userId))
    .orderBy(desc(reservations.beginTimestamp));
  return rows.map(withMine(userId));
}

export async function findReservation(db: Db, userId: string, id: string) {
  const [row] = await allReservations(db).where(and(eq(reservations.id, id), canSeeReservation(db, userId)));
  return row ? withMine(userId)(row) : null;
}

/** Own reservations that no schedule uses, for the schedule form. */
export async function listOpenReservations(db: Db, userId: string) {
  const rows = await allReservations(db)
    .leftJoin(schedules, eq(schedules.reservationId, reservations.id))
    .where(and(eq(reservations.byUserId, userId), isNull(schedules.id)))
    .orderBy(desc(reservations.beginTimestamp));
  return rows.map(withMine(userId));
}

/** A new reservation also gets a schedule, with the person who made it as its first player. */
export const addReservation = (db: Db, userId: string, input: ReservationInput) =>
  db.transaction(async (tx) => {
    const [reservation] = await tx
      .insert(reservations)
      .values({ ...input, byUserId: userId })
      .returning({ id: reservations.id });
    await insertSchedule(tx, userId, {
      beginTimestamp: input.beginTimestamp,
      reservationId: reservation!.id,
    });
  });

const ownReservation = (userId: string, id: string) =>
  and(eq(reservations.id, id), eq(reservations.byUserId, userId));

export const updateReservation = async (db: Db, userId: string, id: string, input: ReservationInput) =>
  changed(await db.update(reservations).set(input).where(ownReservation(userId, id)).returning());

/** Its schedule stays, without a reservation. */
export const deleteReservation = async (db: Db, userId: string, id: string) =>
  changed(await db.delete(reservations).where(ownReservation(userId, id)).returning());

/* Schedules */

export type ScheduleInput = { beginTimestamp: Date; reservationId: string | null };
export type ScheduleFilter = "myUpcoming" | "myPast";

const creators = alias(users, "creator");

/** Whoever can see a schedule can see its reservation too, so this needs only one check. */
async function readSchedules(db: Db, userId: string, which: SQL | undefined) {
  const rows = await db
    .select({
      id: schedules.id,
      beginTimestamp: schedules.beginTimestamp,
      createdByUserId: schedules.createdByUserId,
      createdBy: creators.name,
      reservation: { id: reservations.id, beginTimestamp: reservations.beginTimestamp },
      court: courtLocations.name,
    })
    .from(schedules)
    .innerJoin(creators, eq(creators.id, schedules.createdByUserId))
    .leftJoin(reservations, eq(reservations.id, schedules.reservationId))
    .leftJoin(courtLocations, eq(courtLocations.id, reservations.courtLocationId))
    .where(which)
    .orderBy(asc(schedules.beginTimestamp), schedules.id);

  const players = await db
    .select({
      scheduleId: confirmations.scheduleId,
      id: confirmations.id,
      playerId: users.id,
      name: users.name,
      status: confirmations.status,
    })
    .from(confirmations)
    .innerJoin(users, eq(users.id, confirmations.playerId))
    .where(
      inArray(
        confirmations.scheduleId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(users.name, confirmations.id);

  return rows.map(({ createdByUserId, reservation, court, ...schedule }) => ({
    ...schedule,
    reservation: reservation && { ...reservation, court: court ?? "" },
    mine: createdByUserId === userId,
    players: players
      .filter((each) => each.scheduleId === schedule.id)
      .map(({ id, playerId, name, status }) => ({
        id,
        name,
        me: playerId === userId,
        confirmed: status === "confirmed",
      })),
  }));
}

/** The schedules that a person plays in. "Upcoming" keeps a schedule for one more day. */
export function listSchedules(db: Db, userId: string, filter: ScheduleFilter, now = new Date()) {
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const when =
    filter === "myPast" ? lt(schedules.beginTimestamp, now) : gt(schedules.beginTimestamp, yesterday);
  return readSchedules(db, userId, and(player(db, userId), when));
}

export async function findSchedule(db: Db, userId: string, id: string) {
  const found = await readSchedules(db, userId, and(eq(schedules.id, id), canSeeSchedule(db, userId)));
  return found[0] ?? null;
}

async function insertSchedule(db: Db, userId: string, input: ScheduleInput) {
  const [schedule] = await db
    .insert(schedules)
    .values({ ...input, createdByUserId: userId })
    .returning({ id: schedules.id });
  await db.insert(confirmations).values({ scheduleId: schedule!.id, playerId: userId, status: "confirmed" });
}

/** Everyone on a schedule sees its reservation, so only the owner can attach one. */
const ownsReservation = async (db: Db, userId: string, id: string) =>
  (await db.$count(reservations, ownReservation(userId, id))) > 0;

export async function addSchedule(db: Db, userId: string, input: ScheduleInput) {
  if (input.reservationId && !(await ownsReservation(db, userId, input.reservationId))) return false;
  await db.transaction((tx) => insertSchedule(tx, userId, input));
  return true;
}

const ownSchedule = (userId: string, id: string) =>
  and(eq(schedules.id, id), eq(schedules.createdByUserId, userId));

export async function updateSchedule(db: Db, userId: string, id: string, input: ScheduleInput) {
  const [schedule] = await db.select().from(schedules).where(ownSchedule(userId, id));
  if (!schedule) return false;
  if (
    input.reservationId &&
    input.reservationId !== schedule.reservationId &&
    !(await ownsReservation(db, userId, input.reservationId))
  )
    return false;
  return changed(await db.update(schedules).set(input).where(ownSchedule(userId, id)).returning());
}

/** Its confirmations go too. */
export const deleteSchedule = async (db: Db, userId: string, id: string) =>
  changed(await db.delete(schedules).where(ownSchedule(userId, id)).returning());

/** A player says yes. Nobody can say it for them. */
export const confirm = async (db: Db, userId: string, scheduleId: string) =>
  changed(
    await db
      .update(confirmations)
      .set({ status: "confirmed" })
      .where(and(eq(confirmations.scheduleId, scheduleId), eq(confirmations.playerId, userId)))
      .returning(),
  );
