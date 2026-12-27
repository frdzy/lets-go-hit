import {
  and,
  arrayContains,
  asc,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { alias } from "drizzle-orm/pg-core";
import { arrange, type Answer, type Format, type Status } from "../lib/places.ts";
import { hashSecret, newSecret } from "../lib/secret.ts";
import {
  confirmations,
  courtLocations,
  invitations,
  inviteEmails,
  reservations,
  schedules,
  users,
} from "./schema.ts";

/**
 * Who can see and change what:
 *
 * - An account: only that person. Others see the name, never the email address.
 * - A court: everyone signed in sees it. Only the person who added it changes it.
 * - A schedule: its creator and its players see it. Only its creator changes it, and adds and removes players.
 * - A reservation: its owner sees and changes it. The people on a schedule that uses it see it too.
 * - A confirmation: the people on its schedule see it. Only the player answers.
 * - An invitation: whoever has the link sees its schedule, without ids, and answers for that player.
 *   Only the creator of the schedule sees the email address.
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

/** The clock of the database, so the order of two answers does not depend on two Workers. */
const clock = sql`clock_timestamp()`;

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

export type ScheduleInput = { beginTimestamp: Date; reservationId: string | null; format?: Format };
export type ScheduleFilter = "myUpcoming" | "myPast";

const creators = alias(users, "creator");

const statusOf = (status: string | null): Status =>
  status === "confirmed" || status === "declined" ? status : "invited";

/**
 * Before an answer, a player has the name that the creator typed. If it changed to the name of the
 * account, the creator could find out which addresses have one.
 */
const nameOf = (guestName: string | null, accountName: string | null, status: Status) =>
  (status === "invited" ? guestName || accountName : accountName || guestName) ?? "";

/** Whoever can see a schedule can see its reservation too, so this needs only one check. */
async function readSchedules(db: Db, userId: string, which: SQL | undefined) {
  const rows = await db
    .select({
      id: schedules.id,
      beginTimestamp: schedules.beginTimestamp,
      createdByUserId: schedules.createdByUserId,
      createdBy: creators.name,
      format: schedules.format,
      reservation: {
        id: reservations.id,
        beginTimestamp: reservations.beginTimestamp,
        endTimestamp: reservations.endTimestamp,
      },
      court: courtLocations.name,
    })
    .from(schedules)
    .innerJoin(creators, eq(creators.id, schedules.createdByUserId))
    .leftJoin(reservations, eq(reservations.id, schedules.reservationId))
    .leftJoin(courtLocations, eq(courtLocations.id, reservations.courtLocationId))
    .where(which)
    .orderBy(asc(schedules.beginTimestamp), schedules.id);

  // Those who confirmed come first, in the order in which they did.
  const players = await db
    .select({
      scheduleId: confirmations.scheduleId,
      id: confirmations.id,
      playerId: users.id,
      accountName: users.name,
      guestName: confirmations.guestName,
      status: confirmations.status,
      email: invitations.email,
      sent: invitations.sent,
    })
    .from(confirmations)
    .leftJoin(users, eq(users.id, confirmations.playerId))
    .leftJoin(invitations, eq(invitations.confirmationId, confirmations.id))
    .where(
      and(
        inArray(
          confirmations.scheduleId,
          rows.map((row) => row.id),
        ),
        // The old app left some rows whose account is gone.
        or(isNotNull(users.id), isNotNull(confirmations.guestName)),
      ),
    )
    .orderBy(
      sql`${confirmations.status} is distinct from 'confirmed'`,
      sql`${confirmations.confirmedAt} asc nulls first`,
      sql`coalesce(${confirmations.guestName}, ${users.name})`,
      confirmations.id,
    );

  return rows.map(({ createdByUserId, reservation, court, ...schedule }) => {
    const mine = createdByUserId === userId;
    return {
      ...schedule,
      reservation: reservation && { ...reservation, court: court ?? "" },
      mine,
      players: players
        .filter((each) => each.scheduleId === schedule.id)
        .map(({ id, playerId, accountName, guestName, status, email, sent }) => ({
          id,
          name: nameOf(guestName, accountName, statusOf(status)),
          me: playerId !== null && playerId === userId,
          status: statusOf(status),
          invitation: mine && email !== null ? { email, sent: sent ?? false } : null,
        })),
    };
  });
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
  await db
    .insert(confirmations)
    .values({ scheduleId: schedule!.id, playerId: userId, status: "confirmed", confirmedAt: clock });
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

/* Players */

/**
 * Makes a change to a schedule, and gives the players who moved up from the waitlist with it.
 * Two changes to one schedule take turns, so nobody is told twice.
 */
export const notingMoves = <T>(db: Db, scheduleId: string, change: (tx: Db) => Promise<T>) =>
  db.transaction(async (tx) => {
    await tx.select({ id: schedules.id }).from(schedules).where(eq(schedules.id, scheduleId)).for("update");
    const read = async () => {
      const [schedule] = await readSchedules(tx, "", eq(schedules.id, scheduleId));
      return schedule ? arrange(schedule.format, schedule.players) : { playing: [], waiting: [] };
    };
    const { waiting } = await read();
    const result = await change(tx);
    const { playing } = waiting.length ? await read() : { playing: [] };
    const waited = new Set(waiting.map(({ id }) => id));
    return { result, movedUp: playing.map(({ id }) => id).filter((id) => waited.has(id)) };
  });

/** A second yes keeps the place that the first one got. */
const answered = (answer: Answer) =>
  answer === "confirmed"
    ? {
        status: answer,
        confirmedAt: sql`case when ${confirmations.status} = 'confirmed' then ${confirmations.confirmedAt} else ${clock} end`,
      }
    : { status: answer, confirmedAt: null };

/** A player with an account answers. Nobody can do it for them. */
export const answerSchedule = async (db: Db, userId: string, scheduleId: string, answer: Answer) =>
  changed(
    await db
      .update(confirmations)
      .set(answered(answer))
      .where(and(eq(confirmations.scheduleId, scheduleId), eq(confirmations.playerId, userId)))
      .returning(),
  );

export const ownsSchedule = async (db: Db, userId: string, id: string) =>
  (await db.$count(schedules, ownSchedule(userId, id))) > 0;

/** Someone who has said yes already, so there is nobody to ask. */
export async function addConfirmedName(db: Db, userId: string, scheduleId: string, name: string) {
  if (!(await ownsSchedule(db, userId, scheduleId))) return false;
  await db
    .insert(confirmations)
    .values({ scheduleId, guestName: name, status: "confirmed", confirmedAt: clock });
  return true;
}

/** Any player except the creator. An invited one can no longer use the link. */
export async function removePlayer(db: Db, userId: string, scheduleId: string, id: string) {
  if (!(await ownsSchedule(db, userId, scheduleId))) return false;
  const player = and(
    eq(confirmations.id, id),
    eq(confirmations.scheduleId, scheduleId),
    or(isNull(confirmations.playerId), ne(confirmations.playerId, userId)),
  );
  return changed(await db.delete(confirmations).where(player).returning());
}

/* Invitations */

/** Anyone can make an account, and the app sends these emails to people who did not ask for them. */
export const inviteLimits = { perDay: 20, perAddress: 3 };
type EmailKind = "invite" | "movedUp";
const day = 24 * 60 * 60 * 1000;

export type Refusal = "duplicate" | "limit" | "addressLimit" | "over";
export type Invited = { refused: Refusal } | { id: string; secret: string; email: string };

/** One at a time for each person, so two calls at once cannot both take the last email. */
const waitForTurn = (db: Db, userId: string) =>
  db.execute(sql`select pg_advisory_xact_lock(hashtext(${`invite ${userId}`}))`);

/** A link stops when the schedule begins, so do not send one after that. */
const isOver = async (db: Db, scheduleId: string) =>
  (await db.$count(
    schedules,
    and(eq(schedules.id, scheduleId), gt(schedules.beginTimestamp, new Date())),
  )) === 0;

/** Counts an email before it goes out, unless it is one too many. Each kind has its own limits. */
async function countEmail(
  db: Db,
  userId: string,
  scheduleId: string,
  email: string,
  kind: EmailKind,
): Promise<Refusal | null> {
  if (await isOver(db, scheduleId)) return "over";
  const ofKind = eq(inviteEmails.kind, kind);
  const today = gt(inviteEmails.createdAt, new Date(Date.now() - day));
  const byThem = and(eq(inviteEmails.byUserId, userId), today, ofKind);
  if ((await db.$count(inviteEmails, byThem)) >= inviteLimits.perDay) return "limit";
  const same = and(eq(inviteEmails.scheduleId, scheduleId), eq(inviteEmails.email, email), ofKind);
  if ((await db.$count(inviteEmails, same)) >= inviteLimits.perAddress) return "addressLimit";
  await db.insert(inviteEmails).values({ byUserId: userId, scheduleId, email, kind });
  return null;
}

/** Null when the schedule is not this person's. The caller sends the email, then calls `markSent`. */
export const invite = (
  db: Db,
  userId: string,
  scheduleId: string,
  { name, email, timeZone }: { name: string; email: string; timeZone: string },
): Promise<Invited | null> =>
  db.transaction(async (tx) => {
    if (!(await ownsSchedule(tx, userId, scheduleId))) return null;
    await waitForTurn(tx, userId);
    const there = await tx
      .select({ id: confirmations.id })
      .from(confirmations)
      .leftJoin(users, eq(users.id, confirmations.playerId))
      .leftJoin(invitations, eq(invitations.confirmationId, confirmations.id))
      .where(
        and(
          eq(confirmations.scheduleId, scheduleId),
          or(eq(users.email, email), eq(invitations.email, email)),
        ),
      )
      .limit(1);
    if (there.length) return { refused: "duplicate" };
    const refused = await countEmail(tx, userId, scheduleId, email, "invite");
    if (refused) return { refused };

    const [account] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    const [player] = await tx
      .insert(confirmations)
      .values({ scheduleId, playerId: account?.id, guestName: name, status: "invited" })
      .returning({ id: confirmations.id });
    const secret = newSecret();
    await tx
      .insert(invitations)
      .values({ confirmationId: player!.id, email, hashedSecrets: [hashSecret(secret)], timeZone });
    return { id: player!.id, secret, email };
  });

/** A new link for a player who has not answered. The old ones stop. */
export const inviteAgain = (
  db: Db,
  userId: string,
  scheduleId: string,
  id: string,
  timeZone: string,
): Promise<Invited | null> =>
  db.transaction(async (tx) => {
    await waitForTurn(tx, userId);
    const [invitation] = await tx
      .select({ id: invitations.id, email: invitations.email })
      .from(invitations)
      .innerJoin(confirmations, eq(confirmations.id, invitations.confirmationId))
      .innerJoin(schedules, eq(schedules.id, confirmations.scheduleId))
      .where(
        and(ownSchedule(userId, scheduleId), eq(confirmations.id, id), eq(confirmations.status, "invited")),
      );
    if (!invitation) return null;
    const refused = await countEmail(tx, userId, scheduleId, invitation.email, "invite");
    if (refused) return { refused };
    const secret = newSecret();
    await tx
      .update(invitations)
      .set({ hashedSecrets: [hashSecret(secret)], sent: false, timeZone })
      .where(eq(invitations.id, invitation.id));
    return { id, secret, email: invitation.email };
  });

export async function markSent(db: Db, confirmationId: string) {
  await db.update(invitations).set({ sent: true }).where(eq(invitations.confirmationId, confirmationId));
}

/**
 * One more link for a player who moved up from the waitlist, for the email that says so.
 * Null for a player without an address, and when the email would be one too many.
 */
export const inviteMovedUp = (db: Db, id: string) =>
  db.transaction(async (tx) => {
    const [invitation] = await tx
      .select({
        id: invitations.id,
        email: invitations.email,
        timeZone: invitations.timeZone,
        scheduleId: schedules.id,
        by: schedules.createdByUserId,
      })
      .from(invitations)
      .innerJoin(confirmations, eq(confirmations.id, invitations.confirmationId))
      .innerJoin(schedules, eq(schedules.id, confirmations.scheduleId))
      .where(eq(confirmations.id, id));
    if (!invitation) return null;
    const { email, timeZone, scheduleId, by } = invitation;
    await waitForTurn(tx, by);
    if (await countEmail(tx, by, scheduleId, email, "movedUp")) return null;
    const secret = newSecret();
    await tx
      .update(invitations)
      .set({ hashedSecrets: sql`array_append(${invitations.hashedSecrets}, ${hashSecret(secret)})` })
      .where(eq(invitations.id, invitation.id));
    return { secret, email, timeZone, scheduleId };
  });

/** The player that a link is for, until the schedule begins. */
export async function invitedPlayer(db: Db, secret: string, now: Date) {
  const [player] = await db
    .select({ id: confirmations.id, scheduleId: confirmations.scheduleId })
    .from(invitations)
    .innerJoin(confirmations, eq(confirmations.id, invitations.confirmationId))
    .innerJoin(schedules, eq(schedules.id, confirmations.scheduleId))
    .where(
      and(arrayContains(invitations.hashedSecrets, [hashSecret(secret)]), gt(schedules.beginTimestamp, now)),
    );
  return player ?? null;
}

/** What someone with the link sees, also without an account. It holds no ids and no email address. */
export async function findInvite(db: Db, secret: string, now = new Date()) {
  const player = await invitedPlayer(db, secret, now);
  if (!player) return null;
  // No account has an empty id, so nothing here is "mine".
  const [schedule] = await readSchedules(db, "", eq(schedules.id, player.scheduleId));
  if (!schedule) return null;
  return {
    beginTimestamp: schedule.beginTimestamp,
    createdBy: schedule.createdBy,
    format: schedule.format,
    reservation: schedule.reservation && {
      court: schedule.reservation.court,
      beginTimestamp: schedule.reservation.beginTimestamp,
      endTimestamp: schedule.reservation.endTimestamp,
    },
    players: schedule.players.map(({ id, name, status }) => ({ name, status, me: id === player.id })),
  };
}

export async function answerInvite(db: Db, secret: string, answer: Answer, now = new Date()) {
  const player = await invitedPlayer(db, secret, now);
  if (!player) return false;
  return changed(
    await db.update(confirmations).set(answered(answer)).where(eq(confirmations.id, player.id)).returning(),
  );
}

/** For a new account, whose address is proven: the schedules that this address was invited to. */
export async function connectInvitations(db: Db, userId: string, email: string) {
  const forAddress = db
    .select({ id: invitations.confirmationId })
    .from(invitations)
    .where(eq(invitations.email, email));
  await db
    .update(confirmations)
    .set({ playerId: userId })
    .where(and(isNull(confirmations.playerId), inArray(confirmations.id, forAddress)));
}
