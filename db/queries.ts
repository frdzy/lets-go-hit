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
  teamMembers,
  teamPhones,
  teams,
  users,
  whatsappMessages,
  whatsappPeople,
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
 * - A team: its members see it, and make schedules for it. Only its captain changes it, and sees all
 *   its schedules.
 * - A schedule of a team: someone who is not on the team sees no names, also after joining with the
 *   link, until the creator or the captain says yes. That yes is for one schedule.
 * - Someone on WhatsApp: answers only for themselves, and only Meta can say who writes. A number is
 *   for the captain, and for whoever is asked to say yes to it.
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

/** The captain of the team that a schedule is for. */
const captain = (db: Db, userId: string) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(teams)
      .where(and(eq(teams.id, schedules.teamId), eq(teams.captainId, userId))),
  );

const canSeeSchedule = (db: Db, userId: string) =>
  or(eq(schedules.createdByUserId, userId), player(db, userId), captain(db, userId));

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
  teamId?: string | null;
};
export type ScheduleFilter = "myUpcoming" | "myPast";

const creators = alias(users, "creator");
const bookers = alias(users, "booker");
const walkOnCourts = alias(courtLocations, "walkOnCourt");

const statusOf = (status: string | null): Status =>
  status === "confirmed" || status === "declined" ? status : "invited";

/**
 * Before an answer, a player has the name that the creator typed. If it changed to the name of the
 * account, the creator could find out which addresses have one.
 */
const nameOf = (guestName: string | null, accountName: string | null, status: Status) =>
  (status === "invited" ? guestName || accountName : accountName || guestName) ?? "";

type Place = { id: string; name: string; address: string | null };
export type Court =
  | { kind: "needed" }
  | ({
      kind: "booked";
      beginTimestamp: Date;
      endTimestamp: Date;
      /** Whose reservation it is. Null for someone who may not see names. */
      bookedBy: { name: string; me: boolean; organizer: boolean } | null;
    } & Place)
  | ({ kind: "walkOn" } & Place);

const courtOf = (
  booked: Omit<Extract<Court, { kind: "booked" }>, "kind"> | null,
  walkOn: Omit<Extract<Court, { kind: "walkOn" }>, "kind"> | null,
): Court =>
  booked ? { kind: "booked", ...booked } : walkOn ? { kind: "walkOn", ...walkOn } : { kind: "needed" };

type Seen = { name: string; status: Status; me: boolean };

/** In place of a name, for someone who may not see it. */
const hiddenName = "Player";

/**
 * What someone who still needs a yes sees: which places are taken, but not by whom. Those who did not
 * say yes are left out, because they take no place.
 */
const withoutNames = <P extends Seen>(players: P[]) =>
  players.filter(({ me, status }) => me || status === "confirmed");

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
      booker: { id: bookers.id, name: bookers.name },
      booked: { id: courtLocations.id, name: courtLocations.name, address: courtLocations.address },
      walkOn: { id: walkOnCourts.id, name: walkOnCourts.name, address: walkOnCourts.address },
      team: { id: teams.id, name: teams.name },
      captainId: teams.captainId,
    })
    .from(schedules)
    .innerJoin(creators, eq(creators.id, schedules.createdByUserId))
    .leftJoin(reservations, eq(reservations.id, schedules.reservationId))
    .leftJoin(bookers, eq(bookers.id, reservations.byUserId))
    .leftJoin(courtLocations, eq(courtLocations.id, reservations.courtLocationId))
    .leftJoin(walkOnCourts, eq(walkOnCourts.id, schedules.walkOnCourtId))
    .leftJoin(teams, eq(teams.id, schedules.teamId))
    .where(which)
    .orderBy(asc(schedules.beginTimestamp), schedules.id);

  const listed = db
    .select({ one: sql`1` })
    .from(teamPhones)
    .where(
      and(
        eq(teamPhones.teamId, schedules.teamId),
        or(
          eq(teamPhones.whatsappPersonId, confirmations.whatsappPersonId),
          eq(teamPhones.phone, whatsappPeople.phone),
        ),
      ),
    );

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
      waits: confirmations.waitsForYes,
      onWhatsApp: isNotNull(whatsappPeople.id).mapWith(Boolean),
      phone: whatsappPeople.phone,
      onTeam: sql<boolean>`${or(isNotNull(teamMembers.id), exists(listed))}`,
    })
    .from(confirmations)
    .innerJoin(schedules, eq(schedules.id, confirmations.scheduleId))
    .leftJoin(
      teamMembers,
      and(eq(teamMembers.teamId, schedules.teamId), eq(teamMembers.userId, confirmations.playerId)),
    )
    .leftJoin(users, eq(users.id, confirmations.playerId))
    .leftJoin(whatsappPeople, eq(whatsappPeople.id, confirmations.whatsappPersonId))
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
      // Then the person who asks. `withAnswer` in lib/places.ts gives this order before the server answers.
      sql`${confirmations.status} is distinct from 'confirmed' and ${confirmations.playerId} is distinct from ${userId}`,
      sql`${confirmations.confirmedAt} asc nulls first`,
      sql`coalesce(${confirmations.guestName}, ${users.name})`,
      confirmations.id,
    );

  return rows.map(
    ({
      createdByUserId,
      createdBy,
      reservation,
      booker,
      booked,
      walkOn,
      groupLink,
      team,
      captainId,
      ...schedule
    }) => {
      const mine = createdByUserId === userId;
      const captain = captainId === userId;
      const all = players
        .filter((each) => each.scheduleId === schedule.id)
        .map(
          ({ playerId, accountName, guestName, status, email, sent, onWhatsApp, phone, onTeam, ...each }) => {
            /**
             * True when this person, as the captain, can add the player to the team. Not before the
             * player's answer, because it would tell which addresses have an account.
             */
            const canAdd =
              captain && (playerId !== null || onWhatsApp) && !onTeam && statusOf(status) !== "invited";
            return {
              id: each.id,
              name: nameOf(guestName, accountName, statusOf(status)),
              me: playerId !== null && playerId === userId,
              status: statusOf(status),
              invitation: mine && email !== null ? { email, sent: sent ?? false } : null,
              waits: each.waits,
              canAdd,
              /** Shows who this is to the one who says yes, because people choose their own name. */
              phone: canAdd || (mine && each.waits) ? phone : null,
            };
          },
        );
      const namesHidden = !mine && !captain && all.some(({ me, waits }) => me && waits);
      const bookedBy =
        booker && !namesHidden
          ? { name: booker.name, me: booker.id === userId, organizer: booker.id === createdByUserId }
          : null;
      return {
        ...schedule,
        createdBy: namesHidden && team ? team.name : createdBy,
        court: courtOf(reservation && booked && { ...booked, ...reservation, bookedBy }, walkOn),
        mine,
        captain,
        team,
        namesHidden,
        groupLink: mine && groupLink,
        players: namesHidden
          ? withoutNames(all).map((each, index) =>
              each.me ? each : { ...each, id: `${hiddenName} ${index}`, name: hiddenName, waits: false },
            )
          : all,
      };
    },
  );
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

/** Its maker is the first player. Gives the id of the new schedule, or null when the team is not theirs. */
export function addSchedule(
  db: Db,
  userId: string,
  input: ScheduleInput & { teamId?: null },
): Promise<string>;
export function addSchedule(db: Db, userId: string, input: ScheduleInput): Promise<string | null>;
export function addSchedule(db: Db, userId: string, { court, ...input }: ScheduleInput) {
  return db.transaction(async (tx) => {
    if (input.teamId && !(await isOnTeam(tx, userId, input.teamId))) return null;
    const [schedule] = await tx
      .insert(schedules)
      .values({ ...input, ...(await saveCourt(tx, userId, court)), createdByUserId: userId })
      .returning({ id: schedules.id });
    await tx
      .insert(confirmations)
      .values({ scheduleId: schedule!.id, playerId: userId, status: "confirmed", confirmedAt: clock });
    return schedule!.id;
  });
}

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
    const { teamId = before.teamId } = input;
    if (teamId && teamId !== before.teamId && !(await isOnTeam(tx, userId, teamId))) return false;
    // Without a team, whoever has the link sees the names.
    if (!teamId)
      await tx.update(confirmations).set({ waitsForYes: false }).where(eq(confirmations.scheduleId, id));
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

const leadsSchedule = async (db: Db, userId: string, id: string) =>
  (await db.$count(schedules, and(eq(schedules.id, id), captain(db, userId)))) > 0;

/**
 * Any player except the creator. They can no longer use their link, or join with a group link.
 * The captain of the team removes only someone who waits for a yes, so that is a no.
 */
export async function removePlayer(db: Db, userId: string, scheduleId: string, id: string) {
  const owns = await ownsSchedule(db, userId, scheduleId);
  if (!owns && !(await leadsSchedule(db, userId, scheduleId))) return false;
  const player = and(
    eq(confirmations.id, id),
    eq(confirmations.scheduleId, scheduleId),
    owns
      ? or(isNull(confirmations.playerId), ne(confirmations.playerId, userId))
      : eq(confirmations.waitsForYes, true),
  );
  const [gone] = await db.delete(confirmations).where(player).returning();
  const who = gone?.playerId ?? gone?.whatsappPersonId;
  if (who)
    await db
      .update(schedules)
      .set({ groupLinkRemoved: sql`array_append(${schedules.groupLinkRemoved}, ${who})` })
      .where(and(eq(schedules.id, scheduleId), not(arrayContains(schedules.groupLinkRemoved, [who]))));
  return !!gone;
}

/* Invitations */

/** Anyone can make an account, and the app sends these emails to people who did not ask for them. */
export const inviteLimits = { perDay: 20, perAddress: 3 };
/** To the creator of a schedule, about people who wait for a yes. */
export const waitsEmailsPerSession = 10;
type EmailKind = "invite" | "movedUp" | "waits";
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
  const perAddress = kind === "waits" ? waitsEmailsPerSession : inviteLimits.perAddress;
  if ((await db.$count(inviteEmails, same)) >= perAddress) return "addressLimit";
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

/** Only what the page of a link and an email show. Never who booked it, because the names can be hidden. */
function forLink(court: Court) {
  if (court.kind === "needed") return court;
  if (court.kind === "walkOn") return { kind: court.kind, name: court.name };
  const { kind, name, beginTimestamp, endTimestamp } = court;
  return { kind, name, beginTimestamp, endTimestamp };
}

/** A schedule as this player sees it from outside the app. It holds no ids and no email address. */
export async function detailsFor(
  db: Db,
  /** `isNew` is someone who is not on the team of the schedule, if it has one. */
  player: { id: string | null; scheduleId: string; isNew?: boolean },
) {
  // No account has an empty id, so nothing here is "mine".
  const [schedule] = await readSchedules(db, "", eq(schedules.id, player.scheduleId));
  if (!schedule) return null;
  const { beginTimestamp, endTimestamp, format, court, team, createdBy } = schedule;
  const all = schedule.players.map(({ id, name, status, waits }) => ({
    name,
    status,
    me: id === player.id,
    waits,
  }));
  const namesHidden = team !== null && (player.isNew || all.some(({ me, waits }) => me && waits));
  const players = namesHidden ? withoutNames(all) : all;
  return {
    beginTimestamp,
    createdBy: namesHidden ? team.name : createdBy,
    endTimestamp,
    format,
    court: forLink(court),
    namesHidden,
    players: players.map(({ name, status, me }) => ({
      name: namesHidden && !me ? hiddenName : name,
      status,
      me,
    })),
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
): Promise<{ refused: "over" | "links" } | { secret: string; forTeam: boolean } | null> =>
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
    return { secret, forTeam: schedule.teamId !== null };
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
  const isNew = !(userId && schedule.teamId && (await isOnTeam(db, userId, schedule.teamId)));
  const details = await detailsFor(db, { id: null, scheduleId: schedule.id, isNew });
  if (!details) return null;
  if (userId && schedule.groupLinkRemoved.includes(userId))
    return { kind: "removed" as const, createdBy: details.createdBy };
  const players = details.players.filter(({ status }) => status === "confirmed");
  return { kind: "open" as const, ...details, players };
}

type Refused = { refused: "gone" | "removed" | "crowded" };
/** `firstToWait` is the player, when they now wait for a yes and nobody did before. */
type InLine = { scheduleId: string; firstToWait?: string };
export type Joined =
  | InLine
  | Refused
  /** The creator typed this name for someone. Only the person who joins knows if it is them. */
  | { sameName: string; createdBy: string };

type NewPlayer = Pick<
  typeof confirmations.$inferInsert,
  "playerId" | "whatsappPersonId" | "guestName" | "waitsForYes"
>;

/** Puts someone at the end of the line. The caller holds the schedule, so nobody else can join meanwhile. */
async function getInLine(tx: Db, scheduleId: string, player: NewPlayer) {
  if ((await tx.$count(confirmations, eq(confirmations.scheduleId, scheduleId))) >= groupLinkLimits.players)
    return { refused: "crowded" as const };
  const waiting = and(
    eq(confirmations.scheduleId, scheduleId),
    eq(confirmations.waitsForYes, true),
    eq(confirmations.status, "confirmed"),
  );
  const isFirst = player.waitsForYes && (await tx.$count(confirmations, waiting)) === 0;
  const [added] = await tx
    .insert(confirmations)
    .values({ ...player, scheduleId, status: "confirmed", confirmedAt: clock })
    .returning({ id: confirmations.id });
  return { scheduleId, id: added!.id, ...(isFirst && { firstToWait: added!.id }) };
}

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

    // Someone new sees no names, so do not ask about one either.
    const waitsForYes = !!schedule.teamId && !(await isOnTeam(tx, userId, schedule.teamId));
    if (is !== "other" && !waitsForYes) {
      const [me] = await tx.select({ name: users.name }).from(users).where(eq(users.id, userId));
      const onlyNames = await tx
        .select({ id: confirmations.id, name: confirmations.guestName })
        .from(confirmations)
        .leftJoin(invitations, eq(invitations.confirmationId, confirmations.id))
        .where(
          and(
            eq(confirmations.scheduleId, scheduleId),
            isNull(confirmations.playerId),
            isNull(confirmations.whatsappPersonId),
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

    const joined = await getInLine(tx, scheduleId, { playerId: userId, waitsForYes });
    if ("refused" in joined) return joined;
    const { id: _, ...inLine } = joined;
    return inLine;
  });

/* Teams */

const isOnTeam = async (db: Db, userId: string, teamId: string) =>
  (await db.$count(teamMembers, and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)))) > 0;

const ownTeam = (userId: string, id: string) => and(eq(teams.id, id), eq(teams.captainId, userId));

/** Its maker is the captain. Gives the id of the new team. */
export const addTeam = (db: Db, userId: string, name: string) =>
  db.transaction(async (tx) => {
    const [team] = await tx.insert(teams).values({ name, captainId: userId }).returning({ id: teams.id });
    await tx.insert(teamMembers).values({ teamId: team!.id, userId });
    return team!.id;
  });

export const renameTeam = async (db: Db, userId: string, id: string, name: string) =>
  changed(await db.update(teams).set({ name }).where(ownTeam(userId, id)).returning());

/** The teams that a person is on. */
export async function listTeams(db: Db, userId: string) {
  const rows = await db
    .select({ id: teams.id, name: teams.name, captainId: teams.captainId })
    .from(teams)
    .innerJoin(teamMembers, and(eq(teamMembers.teamId, teams.id), eq(teamMembers.userId, userId)))
    .orderBy(asc(teams.name), teams.id);
  return rows.map(({ captainId, ...team }) => ({ ...team, mine: captainId === userId }));
}

/**
 * For someone on the team. Only the captain sees phone numbers, and who waits for a yes in the
 * sessions to come.
 */
export async function findTeam(db: Db, userId: string, id: string, now = new Date()) {
  const team = (await listTeams(db, userId)).find((team) => team.id === id);
  if (!team) return null;
  const members = await db
    .select({ id: teamMembers.id, name: users.name, captain: sql<boolean>`${users.id} = ${teams.captainId}` })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(eq(teamMembers.teamId, id))
    .orderBy(asc(users.name), teamMembers.id);
  const phones = await db
    .select({ id: teamPhones.id, name: teamPhones.name, phone: teamPhones.phone })
    .from(teamPhones)
    .where(eq(teamPhones.teamId, id))
    .orderBy(asc(teamPhones.name), teamPhones.id);
  const waiting = team.mine
    ? await db
        .select({
          scheduleId: schedules.id,
          beginTimestamp: schedules.beginTimestamp,
          names: sql<
            string[]
          >`array_agg(coalesce(${users.name}, ${confirmations.guestName}) order by ${confirmations.confirmedAt})`,
        })
        .from(schedules)
        .innerJoin(confirmations, eq(confirmations.scheduleId, schedules.id))
        .leftJoin(users, eq(users.id, confirmations.playerId))
        .where(
          and(
            eq(schedules.teamId, id),
            gt(schedules.beginTimestamp, now),
            eq(confirmations.waitsForYes, true),
            eq(confirmations.status, "confirmed"),
          ),
        )
        .groupBy(schedules.id)
        .orderBy(asc(schedules.beginTimestamp), schedules.id)
    : [];
  return {
    ...team,
    members,
    phones: phones.map(({ phone, ...person }) => ({ ...person, phone: team.mine ? phone : null })),
    waiting,
  };
}

/** The captain stays. Someone who is removed keeps the sessions that they are in. */
export async function removeMember(db: Db, userId: string, teamId: string, id: string) {
  if (!(await db.$count(teams, ownTeam(userId, teamId)))) return false;
  const member = and(eq(teamMembers.id, id), eq(teamMembers.teamId, teamId), ne(teamMembers.userId, userId));
  return changed(await db.delete(teamMembers).where(member).returning());
}

/** Ends the wait of one person in all schedules of a team. Gives the players who waited. */
async function endWaits(db: Db, teamId: string, person: SQL | undefined) {
  const ofTeam = db.select({ id: schedules.id }).from(schedules).where(eq(schedules.teamId, teamId));
  const ended = await db
    .update(confirmations)
    .set({ waitsForYes: false })
    .where(and(person, eq(confirmations.waitsForYes, true), inArray(confirmations.scheduleId, ofTeam)))
    .returning({ id: confirmations.id });
  return ended.map(({ id }) => id);
}

/**
 * A number that the captain typed. Whoever writes from it on WhatsApp needs no yes, also when they
 * wait for one already. Gives the players who waited. A number that is there already gets the new name.
 */
export const addPhone = (
  db: Db,
  userId: string,
  teamId: string,
  person: { name: string; phone: string },
): Promise<string[] | false> =>
  db.transaction(async (tx) => {
    if (!(await tx.$count(teams, ownTeam(userId, teamId)))) return false;
    await tx
      .insert(teamPhones)
      .values({ teamId, ...person })
      .onConflictDoUpdate({ target: [teamPhones.teamId, teamPhones.phone], set: { name: person.name } });
    const [known] = await tx.select().from(whatsappPeople).where(eq(whatsappPeople.phone, person.phone));
    return known ? endWaits(tx, teamId, eq(confirmations.whatsappPersonId, known.id)) : [];
  });

/** As with a member, they keep the sessions that they are in. */
export async function removePhone(db: Db, userId: string, teamId: string, id: string) {
  if (!(await db.$count(teams, ownTeam(userId, teamId)))) return false;
  const phone = and(eq(teamPhones.id, id), eq(teamPhones.teamId, teamId));
  return changed(await db.delete(teamPhones).where(phone).returning());
}

/**
 * The yes of the creator or the captain, for one schedule. The place does not change, because the
 * person has been in line since their own yes. Only the captain can add them to the team with it.
 * Gives the players who no longer wait, or false when this person may not say yes.
 */
export const sayYes = (
  db: Db,
  userId: string,
  scheduleId: string,
  id: string,
  toTeam: boolean,
): Promise<string[] | false> =>
  db.transaction(async (tx) => {
    if (toTeam) return addToTeam(tx, userId, scheduleId, id);
    if (!(await ownsSchedule(tx, userId, scheduleId)) && !(await leadsSchedule(tx, userId, scheduleId)))
      return false;
    const player = and(eq(confirmations.id, id), eq(confirmations.scheduleId, scheduleId));
    if (!(await tx.$count(confirmations, player))) return false;
    const ended = await tx
      .update(confirmations)
      .set({ waitsForYes: false })
      .where(and(player, eq(confirmations.waitsForYes, true)))
      .returning({ id: confirmations.id });
    return ended.map(({ id }) => id);
  });

/** Someone on the team needs no yes, so this ends the wait in all its schedules. As with `sayYes`. */
export const addToTeam = (
  db: Db,
  userId: string,
  scheduleId: string,
  id: string,
): Promise<string[] | false> =>
  db.transaction(async (tx) => {
    const [player] = await tx
      .select({
        userId: confirmations.playerId,
        name: confirmations.guestName,
        whatsapp: { id: whatsappPeople.id, phone: whatsappPeople.phone },
        teamId: schedules.teamId,
      })
      .from(confirmations)
      .innerJoin(schedules, eq(schedules.id, confirmations.scheduleId))
      .leftJoin(whatsappPeople, eq(whatsappPeople.id, confirmations.whatsappPersonId))
      .where(
        and(
          eq(confirmations.id, id),
          eq(schedules.id, scheduleId),
          inArray(confirmations.status, ["confirmed", "declined"]),
          captain(tx, userId),
        ),
      );
    if (!player?.teamId) return false;
    const { userId: account, whatsapp, teamId } = player;
    if (account) {
      await tx.insert(teamMembers).values({ teamId, userId: account }).onConflictDoNothing();
      return endWaits(tx, teamId, eq(confirmations.playerId, account));
    }
    if (!whatsapp) return false;
    const { id: whatsappPersonId, phone } = whatsapp;
    await tx
      .insert(teamPhones)
      .values({ teamId, name: player.name ?? "", ...(phone ? { phone } : { whatsappPersonId }) })
      .onConflictDoNothing();
    return endWaits(tx, teamId, eq(confirmations.whatsappPersonId, whatsappPersonId));
  });

/** Where to tell the creator that this player waits for a yes. Null when it is one email too many. */
export const noteWaiting = (db: Db, id: string) =>
  db.transaction(async (tx) => {
    const [found] = await tx
      .select({
        by: schedules.createdByUserId,
        scheduleId: schedules.id,
        email: creators.email,
        timeZone: schedules.groupLinkTimeZone,
        beginTimestamp: schedules.beginTimestamp,
        name: sql<string>`coalesce(${users.name}, ${confirmations.guestName}, '')`,
        team: teams.name,
      })
      .from(confirmations)
      .innerJoin(schedules, eq(schedules.id, confirmations.scheduleId))
      .innerJoin(teams, eq(teams.id, schedules.teamId))
      .innerJoin(creators, eq(creators.id, schedules.createdByUserId))
      .leftJoin(users, eq(users.id, confirmations.playerId))
      .where(eq(confirmations.id, id));
    if (!found) return null;
    const { by, timeZone, ...rest } = found;
    await waitForTurn(tx, by);
    if (await countEmail(tx, by, rest.scheduleId, rest.email, "waits")) return null;
    return { ...rest, timeZone: timeZone ?? "UTC" };
  });

/* WhatsApp */

/** Meta sends a message again for up to 7 days when it got no answer. */
const messagesKeptFor = 8 * day;

/** False for a message that the app has seen already. */
export async function isNewMessage(db: Db, id: string) {
  await db
    .delete(whatsappMessages)
    .where(lt(whatsappMessages.createdAt, new Date(Date.now() - messagesKeptFor)));
  return changed(await db.insert(whatsappMessages).values({ id }).onConflictDoNothing().returning());
}

/** After a failure, so that Meta's next try counts. */
export async function forgetMessage(db: Db, id: string) {
  await db.delete(whatsappMessages).where(eq(whatsappMessages.id, id));
}

/** Who wrote, as Meta says it. At least one of the first two is there. */
export type Writer = { phone: string | null; metaUserId: string | null; name: string };
export type WhatsAppPerson = typeof whatsappPeople.$inferSelect;

/** Finds the person who wrote just now, or makes a new one. */
export const knowWriter = (db: Db, { phone, metaUserId, name }: Writer): Promise<WhatsAppPerson> =>
  db.transaction(async (tx) => {
    // Two first messages at once would make one person twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('whatsapp person'))`);
    const find = async (which: SQL) => (await tx.select().from(whatsappPeople).where(which))[0];
    const byId = metaUserId ? await find(eq(whatsappPeople.metaUserId, metaUserId)) : undefined;
    const byPhone = phone ? await find(eq(whatsappPeople.phone, phone)) : undefined;
    // Meta gives a new ID with a new number. So another ID at this number is another person now.
    const sameNumber = byPhone && !(metaUserId && byPhone.metaUserId) ? byPhone : undefined;
    const known = byId ?? sameNumber;
    if (phone && byPhone && byPhone.id !== known?.id)
      await tx.update(whatsappPeople).set({ phone: null }).where(eq(whatsappPeople.id, byPhone.id));
    const [person] = known
      ? await tx
          .update(whatsappPeople)
          .set({
            name,
            lastWroteAt: clock,
            // A message without one of them does not mean that it is gone.
            phone: phone ?? known.phone,
            metaUserId: metaUserId ?? known.metaUserId,
          })
          .where(eq(whatsappPeople.id, known.id))
          .returning()
      : await tx.insert(whatsappPeople).values({ phone, metaUserId, name, lastWroteAt: clock }).returning();
    return person!;
  });

/** The captain's name for someone whom the team knows on WhatsApp. */
async function nameOnTeam(db: Db, { id, phone }: WhatsAppPerson, teamId: string) {
  const them = or(eq(teamPhones.whatsappPersonId, id), phone ? eq(teamPhones.phone, phone) : undefined);
  const [found] = await db
    .select({ name: teamPhones.name })
    .from(teamPhones)
    .where(and(eq(teamPhones.teamId, teamId), them))
    .orderBy(asc(teamPhones.createdAt))
    .limit(1);
  return found?.name ?? null;
}

/** The same as `joinWithGroupLink`, for someone who sent the link's code in the chat. `id` is the player. */
export const joinOnWhatsApp = (
  db: Db,
  person: WhatsAppPerson,
  secret: string,
  now = new Date(),
): Promise<(InLine & { id: string }) | Refused> =>
  db.transaction(async (tx) => {
    const [schedule] = await tx.select().from(schedules).where(withGroupLink(secret, now)).for("update");
    if (!schedule) return { refused: "gone" };
    const there = await answerOnWhatsApp(tx, person.id, schedule.id, "confirmed", now);
    if (there) return { scheduleId: schedule.id, id: there };
    if (schedule.groupLinkRemoved.includes(person.id)) return { refused: "removed" };
    const known = schedule.teamId ? await nameOnTeam(tx, person, schedule.teamId) : null;
    return getInLine(tx, schedule.id, {
      whatsappPersonId: person.id,
      guestName: known ?? person.name,
      waitsForYes: schedule.teamId !== null && known === null,
    });
  });

/** Gives the player, or null when this person is not on the schedule or it has begun. */
export async function answerOnWhatsApp(
  db: Db,
  personId: string,
  scheduleId: string,
  answer: Answer,
  now = new Date(),
) {
  const toCome = db
    .select({ id: schedules.id })
    .from(schedules)
    .where(and(eq(schedules.id, scheduleId), gt(schedules.beginTimestamp, now)));
  const [player] = await db
    .update(confirmations)
    .set(answered(answer))
    .where(and(eq(confirmations.whatsappPersonId, personId), inArray(confirmations.scheduleId, toCome)))
    .returning({ id: confirmations.id });
  return player?.id ?? null;
}

/** The player that this person is in the next session that they said yes to. */
export async function nextOnWhatsApp(db: Db, personId: string, now = new Date()) {
  const [player] = await db
    .select({ id: confirmations.id })
    .from(confirmations)
    .innerJoin(schedules, eq(schedules.id, confirmations.scheduleId))
    .where(
      and(
        eq(confirmations.whatsappPersonId, personId),
        eq(confirmations.status, "confirmed"),
        gt(schedules.beginTimestamp, now),
      ),
    )
    .orderBy(asc(schedules.beginTimestamp), confirmations.id)
    .limit(1);
  return player?.id ?? null;
}

/**
 * Where to write to a player on WhatsApp. Null for all other players. `canWrite` is false when Meta
 * would refuse the message, because they wrote too long ago.
 */
export async function whatsappPlayer(db: Db, id: string, now = new Date()) {
  const [player] = await db
    .select({
      id: confirmations.id,
      scheduleId: schedules.id,
      to: { phone: whatsappPeople.phone, metaUserId: whatsappPeople.metaUserId },
      timeZone: sql<string>`coalesce(${schedules.groupLinkTimeZone}, 'UTC')`,
      isIn: sql<boolean>`${confirmations.status} = 'confirmed'`,
      canWrite: and(
        gt(whatsappPeople.lastWroteAt, new Date(now.getTime() - day)),
        gt(schedules.beginTimestamp, now),
      )!.mapWith(Boolean),
    })
    .from(confirmations)
    .innerJoin(schedules, eq(schedules.id, confirmations.scheduleId))
    .innerJoin(whatsappPeople, eq(whatsappPeople.id, confirmations.whatsappPersonId))
    .where(eq(confirmations.id, id));
  return player ?? null;
}
