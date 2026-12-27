import {
  and,
  arrayContains,
  asc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  not,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { alias } from "drizzle-orm/pg-core";
import { arrange, type Answer, type Format, type Status } from "../lib/places.ts";
import { maybeSamePerson } from "../lib/plain-name.ts";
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
 * - A reservation: the people on a schedule that uses it see it. Its owner changes it with the schedule.
 * - A confirmation: the people on its schedule see it. Only the player answers.
 * - An invitation: whoever has the link sees its schedule, without ids, and answers for that player.
 *   Only the creator of the schedule sees the email address.
 * - A group link: whoever has it sees its schedule, without ids, and joins with an account. Only the
 *   creator makes it, turns it off and sees that there is one.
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

const day = 24 * 60 * 60 * 1000;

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
  return { ...court, mine: addedById === userId, used: await isUsed(db, id) };
}

/** A court that someone has booked, or wants to walk on to, must stay. */
const isUsed = async (db: Db, courtId: string) =>
  (await db.$count(reservations, eq(reservations.courtLocationId, courtId))) > 0 ||
  (await db.$count(schedules, eq(schedules.walkOnCourtId, courtId))) > 0;

export async function addCourt(db: Db, userId: string, input: CourtInput) {
  await db.insert(courtLocations).values({ ...input, addedById: userId });
}

const ownCourt = (userId: string, id: string) =>
  and(eq(courtLocations.id, id), eq(courtLocations.addedById, userId));

export const updateCourt = async (db: Db, userId: string, id: string, input: CourtInput) =>
  changed(await db.update(courtLocations).set(input).where(ownCourt(userId, id)).returning());

export async function deleteCourt(db: Db, userId: string, id: string) {
  if (await isUsed(db, id)) return false;
  return changed(await db.delete(courtLocations).where(ownCourt(userId, id)).returning());
}

/* Schedules */

export type Booking = { courtLocationId: string; beginTimestamp: Date; endTimestamp: Date };
export type CourtChoice =
  { kind: "needed" } | ({ kind: "booked" } & Booking) | { kind: "walkOn"; courtLocationId: string };
export type ScheduleInput = {
  beginTimestamp: Date;
  endTimestamp?: Date | null;
  format?: Format;
  court: CourtChoice;
};
export type ScheduleFilter = "myUpcoming" | "myPast";

const creators = alias(users, "creator");
const walkOnCourts = alias(courtLocations, "walkOnCourt");

const statusOf = (status: string | null): Status =>
  status === "confirmed" || status === "declined" ? status : "invited";

/**
 * Before an answer, a player has the name that the creator typed. If it changed to the name of the
 * account, the creator could find out which addresses have one.
 */
const nameOf = (guestName: string | null, accountName: string | null, status: Status) =>
  (status === "invited" ? guestName || accountName : accountName || guestName) ?? "";

export type Court =
  | { kind: "needed" }
  | { kind: "booked"; id: string; name: string; beginTimestamp: Date; endTimestamp: Date }
  | { kind: "walkOn"; id: string; name: string };

const courtOf = (
  booked: Omit<Extract<Court, { kind: "booked" }>, "kind"> | null,
  walkOn: Omit<Extract<Court, { kind: "walkOn" }>, "kind"> | null,
): Court =>
  booked ? { kind: "booked", ...booked } : walkOn ? { kind: "walkOn", ...walkOn } : { kind: "needed" };

/** Whoever can see a schedule can see its reservation too, so this needs only one check. */
async function readSchedules(db: Db, userId: string, which: SQL | undefined) {
  const rows = await db
    .select({
      id: schedules.id,
      beginTimestamp: schedules.beginTimestamp,
      endTimestamp: schedules.endTimestamp,
      createdByUserId: schedules.createdByUserId,
      createdBy: creators.name,
      format: schedules.format,
      groupLink: sql<boolean>`cardinality(${schedules.groupLinkHashes}) > 0`,
      reservation: { beginTimestamp: reservations.beginTimestamp, endTimestamp: reservations.endTimestamp },
      booked: { id: courtLocations.id, name: courtLocations.name },
      walkOn: { id: walkOnCourts.id, name: walkOnCourts.name },
    })
    .from(schedules)
    .innerJoin(creators, eq(creators.id, schedules.createdByUserId))
    .leftJoin(reservations, eq(reservations.id, schedules.reservationId))
    .leftJoin(courtLocations, eq(courtLocations.id, reservations.courtLocationId))
    .leftJoin(walkOnCourts, eq(walkOnCourts.id, schedules.walkOnCourtId))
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

  return rows.map(({ createdByUserId, reservation, booked, walkOn, groupLink, ...schedule }) => {
    const mine = createdByUserId === userId;
    return {
      ...schedule,
      court: courtOf(reservation && booked && { ...booked, ...reservation }, walkOn),
      mine,
      groupLink: mine && groupLink,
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

/**
 * The schedules that a person plays in. "Upcoming" also has those of the last days, because the
 * calendar begins on Sunday. Only the browser knows where that day begins, so it takes a day too many.
 */
export function listSchedules(db: Db, userId: string, filter: ScheduleFilter, now = new Date()) {
  const lastSunday = new Date(now.getTime() - 8 * day);
  const when =
    filter === "myPast" ? lt(schedules.beginTimestamp, now) : gt(schedules.beginTimestamp, lastSunday);
  return readSchedules(db, userId, and(player(db, userId), when));
}

export async function findSchedule(db: Db, userId: string, id: string) {
  const found = await readSchedules(db, userId, and(eq(schedules.id, id), canSeeSchedule(db, userId)));
  return found[0] ?? null;
}

/**
 * Saves the court of a schedule, and gives what the schedule points to. `reservationId` is the one that
 * it has now. A new time changes that reservation in place, also for another schedule that uses it.
 */
async function saveCourt(db: Db, userId: string, court: CourtChoice, reservationId: string | null = null) {
  if (court.kind !== "booked")
    return { reservationId: null, walkOnCourtId: court.kind === "walkOn" ? court.courtLocationId : null };
  const { kind: _, ...booking } = court;
  const own = and(eq(reservations.id, reservationId ?? ""), eq(reservations.byUserId, userId));
  if (changed(await db.update(reservations).set(booking).where(own).returning()))
    return { reservationId, walkOnCourtId: null };
  const [made] = await db
    .insert(reservations)
    .values({ ...booking, byUserId: userId })
    .returning({ id: reservations.id });
  return { reservationId: made!.id, walkOnCourtId: null };
}

/** No page shows a reservation without a schedule, so it goes with the last one that used it. */
async function dropUnused(db: Db, userId: string, reservationId: string | null) {
  if (!reservationId || (await db.$count(schedules, eq(schedules.reservationId, reservationId)))) return;
  await db
    .delete(reservations)
    .where(and(eq(reservations.id, reservationId), eq(reservations.byUserId, userId)));
}

/** Its maker is the first player. Gives the id of the new schedule. */
export const addSchedule = (db: Db, userId: string, { court, ...input }: ScheduleInput) =>
  db.transaction(async (tx) => {
    const [schedule] = await tx
      .insert(schedules)
      .values({ ...input, ...(await saveCourt(tx, userId, court)), createdByUserId: userId })
      .returning({ id: schedules.id });
    await tx
      .insert(confirmations)
      .values({ scheduleId: schedule!.id, playerId: userId, status: "confirmed", confirmedAt: clock });
    return schedule!.id;
  });

const ownSchedule = (userId: string, id: string) =>
  and(eq(schedules.id, id), eq(schedules.createdByUserId, userId));

export const updateSchedule = (
  db: Db,
  userId: string,
  id: string,
  { court, ...input }: ScheduleInput,
): Promise<boolean> =>
  db.transaction(async (tx) => {
    const [before] = await tx.select().from(schedules).where(ownSchedule(userId, id)).for("update");
    if (!before) return false;
    const places = await saveCourt(tx, userId, court, before.reservationId);
    await tx
      .update(schedules)
      .set({ ...input, ...places })
      .where(ownSchedule(userId, id));
    await dropUnused(tx, userId, before.reservationId);
    return true;
  });

/** Its players and its reservation go too. */
export const deleteSchedule = (db: Db, userId: string, id: string): Promise<boolean> =>
  db.transaction(async (tx) => {
    const [gone] = await tx.delete(schedules).where(ownSchedule(userId, id)).returning();
    if (!gone) return false;
    await dropUnused(tx, userId, gone.reservationId);
    return true;
  });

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

/** Any player except the creator. They can no longer use their link, or join with a group link. */
export async function removePlayer(db: Db, userId: string, scheduleId: string, id: string) {
  if (!(await ownsSchedule(db, userId, scheduleId))) return false;
  const player = and(
    eq(confirmations.id, id),
    eq(confirmations.scheduleId, scheduleId),
    or(isNull(confirmations.playerId), ne(confirmations.playerId, userId)),
  );
  const [gone] = await db.delete(confirmations).where(player).returning();
  if (gone?.playerId)
    await db
      .update(schedules)
      .set({ groupLinkRemoved: sql`array_append(${schedules.groupLinkRemoved}, ${gone.playerId})` })
      .where(
        and(eq(schedules.id, scheduleId), not(arrayContains(schedules.groupLinkRemoved, [gone.playerId]))),
      );
  return !!gone;
}

/* Invitations */

/** Anyone can make an account, and the app sends these emails to people who did not ask for them. */
export const inviteLimits = { perDay: 20, perAddress: 3 };
type EmailKind = "invite" | "movedUp";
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
 * Where to write to a player who moved up from the waitlist. Someone who was invited gets one more link,
 * and someone who joined with a group link needs none, because they have an account.
 * Null for a player with only a name, and when the email would be one too many.
 */
export const inviteMovedUp = (db: Db, id: string) =>
  db.transaction(async (tx) => {
    const [player] = await tx
      .select({
        invitation: { id: invitations.id, email: invitations.email, timeZone: invitations.timeZone },
        account: users.email,
        groupTimeZone: schedules.groupLinkTimeZone,
        scheduleId: schedules.id,
        by: schedules.createdByUserId,
      })
      .from(confirmations)
      .innerJoin(schedules, eq(schedules.id, confirmations.scheduleId))
      .leftJoin(invitations, eq(invitations.confirmationId, confirmations.id))
      .leftJoin(users, eq(users.id, confirmations.playerId))
      .where(eq(confirmations.id, id));
    if (!player) return null;
    const { invitation, scheduleId, by } = player;
    const email = invitation?.email ?? player.account;
    const timeZone = invitation?.timeZone ?? player.groupTimeZone;
    if (!email || !timeZone) return null;
    await waitForTurn(tx, by);
    if (await countEmail(tx, by, scheduleId, email, "movedUp")) return null;
    const secret = invitation && newSecret();
    if (secret)
      await tx
        .update(invitations)
        .set({ hashedSecrets: sql`array_append(${invitations.hashedSecrets}, ${hashSecret(secret)})` })
        .where(eq(invitations.id, invitation.id));
    return { id, scheduleId, email, timeZone, secret };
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

function withoutId(court: Court) {
  if (court.kind === "needed") return court;
  const { id: _, ...rest } = court;
  return rest;
}

/** A schedule as this player sees it from outside the app. It holds no ids and no email address. */
export async function detailsFor(db: Db, player: { id: string | null; scheduleId: string }) {
  // No account has an empty id, so nothing here is "mine".
  const [schedule] = await readSchedules(db, "", eq(schedules.id, player.scheduleId));
  if (!schedule) return null;
  return {
    beginTimestamp: schedule.beginTimestamp,
    createdBy: schedule.createdBy,
    endTimestamp: schedule.endTimestamp,
    format: schedule.format,
    court: withoutId(schedule.court),
    players: schedule.players.map(({ id, name, status }) => ({ name, status, me: id === player.id })),
  };
}

/** What someone with the link sees, also without an account. */
export async function findInvite(db: Db, secret: string, now = new Date()) {
  const player = await invitedPlayer(db, secret, now);
  return player && detailsFor(db, player);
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

/* The link for a group */

/** `links` for one schedule. A link adds nobody when a schedule has this many `players` on its list. */
export const groupLinkLimits = { links: 20, players: 24 };

/**
 * One more link that lets anyone who has it join. The ones from before keep working, because the
 * database holds only hashes, so nobody can see an old link again. Null when the schedule is not
 * this person's.
 */
export const makeGroupLink = (
  db: Db,
  userId: string,
  scheduleId: string,
  timeZone: string,
): Promise<{ refused: "over" | "links" } | { secret: string } | null> =>
  db.transaction(async (tx) => {
    const [schedule] = await tx.select().from(schedules).where(ownSchedule(userId, scheduleId)).for("update");
    if (!schedule) return null;
    if (await isOver(tx, scheduleId)) return { refused: "over" };
    if (schedule.groupLinkHashes.length >= groupLinkLimits.links) return { refused: "links" };
    const secret = newSecret();
    await tx
      .update(schedules)
      .set({
        groupLinkHashes: [...schedule.groupLinkHashes, hashSecret(secret)],
        groupLinkTimeZone: timeZone,
      })
      .where(eq(schedules.id, scheduleId));
    return { secret };
  });

/** All links of the schedule. Those who joined stay. */
export const turnOffGroupLink = async (db: Db, userId: string, scheduleId: string) =>
  changed(
    await db
      .update(schedules)
      .set({ groupLinkHashes: [] })
      .where(ownSchedule(userId, scheduleId))
      .returning(),
  );

const withGroupLink = (secret: string, now: Date) =>
  and(arrayContains(schedules.groupLinkHashes, [hashSecret(secret)]), gt(schedules.beginTimestamp, now));

const onSchedule = (scheduleId: string, userId: string) =>
  and(eq(confirmations.scheduleId, scheduleId), eq(confirmations.playerId, userId));

/** What someone with the link sees, also without an account: only those who said yes. */
export async function findGroupLink(db: Db, userId: string | null, secret: string, now = new Date()) {
  const [schedule] = await db.select().from(schedules).where(withGroupLink(secret, now));
  if (!schedule) return null;
  if (userId && (await db.$count(confirmations, onSchedule(schedule.id, userId))))
    return { kind: "player" as const, scheduleId: schedule.id };
  const details = await detailsFor(db, { id: null, scheduleId: schedule.id });
  if (!details) return null;
  if (userId && schedule.groupLinkRemoved.includes(userId))
    return { kind: "removed" as const, createdBy: details.createdBy };
  const players = details.players.filter(({ status }) => status === "confirmed");
  return { kind: "open" as const, ...details, players };
}

export type Joined =
  | { scheduleId: string }
  | { refused: "gone" | "removed" | "crowded" }
  /** The creator typed this name for someone. Only the person who joins knows if it is them. */
  | { sameName: string; createdBy: string };

/** Two people who join one schedule take turns, so one person cannot get two places. */
export const joinWithGroupLink = (
  db: Db,
  userId: string,
  secret: string,
  /** The answer when a player has the same name. */
  is?: "same" | "other",
  now = new Date(),
): Promise<Joined> =>
  db.transaction(async (tx) => {
    const [schedule] = await tx.select().from(schedules).where(withGroupLink(secret, now)).for("update");
    if (!schedule) return { refused: "gone" };
    const scheduleId = schedule.id;
    if (await answerSchedule(tx, userId, scheduleId, "confirmed")) return { scheduleId };
    if (schedule.groupLinkRemoved.includes(userId)) return { refused: "removed" };

    if (is !== "other") {
      const [me] = await tx.select({ name: users.name }).from(users).where(eq(users.id, userId));
      const onlyNames = await tx
        .select({ id: confirmations.id, name: confirmations.guestName })
        .from(confirmations)
        .leftJoin(invitations, eq(invitations.confirmationId, confirmations.id))
        .where(
          and(
            eq(confirmations.scheduleId, scheduleId),
            isNull(confirmations.playerId),
            isNull(invitations.id),
          ),
        )
        .orderBy(confirmations.confirmedAt, confirmations.id);
      const same = onlyNames.find(({ name }) => maybeSamePerson(name ?? "", me?.name ?? ""));
      if (same && is === "same") {
        // Keeps the place, because it was theirs.
        await tx.update(confirmations).set({ playerId: userId }).where(eq(confirmations.id, same.id));
        return { scheduleId };
      }
      if (same) {
        const [creator] = await tx
          .select({ name: users.name })
          .from(users)
          .where(eq(users.id, schedule.createdByUserId));
        return { sameName: same.name ?? "", createdBy: creator?.name ?? "" };
      }
    }

    if ((await tx.$count(confirmations, eq(confirmations.scheduleId, scheduleId))) >= groupLinkLimits.players)
      return { refused: "crowded" };
    await tx
      .insert(confirmations)
      .values({ scheduleId, playerId: userId, status: "confirmed", confirmedAt: clock });
    return { scheduleId };
  });
