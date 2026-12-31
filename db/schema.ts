import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  type PgColumn,
} from "drizzle-orm/pg-core";
import type { Format } from "../lib/places.ts";

/**
 * The first five tables come from the RedwoodJS app and keep its names, so its data stays as it is.
 */

const id = () =>
  text()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
/** UTC without a time zone, as Prisma made them. */
const time = () => timestamp({ precision: 3 });
const now = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const users = pgTable(
  "User",
  {
    id: id(),
    email: text().notNull(),
    name: text().notNull().default(""),
    // The rest is for sign-in, see lib/auth.ts.
    emailVerified: boolean().notNull().default(false),
    image: text(),
    createdAt: now(),
    updatedAt: now(),
  },
  (table) => [uniqueIndex("User_email_key").on(table.email)],
);

const userId = () => text().references((): PgColumn => users.id);

export const courtLocations = pgTable("CourtLocation", {
  id: id(),
  name: text().notNull(),
  address: text(),
  notes: text(),
  addedById: text().references(() => users.id, { onDelete: "set null" }),
});

export const reservations = pgTable(
  "Reservation",
  {
    id: id(),
    beginTimestamp: time().notNull(),
    endTimestamp: time().notNull(),
    courtLocationId: text()
      .notNull()
      .references(() => courtLocations.id),
    byUserId: userId().notNull(),
  },
  (table) => [index().on(table.byUserId), index().on(table.courtLocationId)],
);

/** People who play together. Its captain is a member too. */
export const teams = pgTable(
  "Team",
  {
    id: id(),
    name: text().notNull(),
    captainId: userId().notNull(),
    createdAt: now(),
  },
  (table) => [index().on(table.captainId)],
);

export const teamMembers = pgTable(
  "TeamMember",
  {
    id: id(),
    teamId: text()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: now(),
  },
  (table) => [uniqueIndex().on(table.teamId, table.userId), index().on(table.userId)],
);

/** Someone who answers in the chat with the app's number on WhatsApp. They need no account. */
export const whatsappPeople = pgTable("WhatsAppPerson", {
  id: id(),
  /** Digits, with the country code. Empty for someone who hides it from businesses. */
  phone: text().unique(),
  /** Meta's own ID for this person and this business. Older messages may have none. */
  metaUserId: text().unique(),
  /** What the person calls themselves on WhatsApp. */
  name: text().notNull(),
  /** The app can write back for 24 hours after this. */
  lastWroteAt: timestamp({ withTimezone: true }).notNull(),
  createdAt: now(),
});

/** Who needs no yes on WhatsApp: a number that the captain typed, or someone whom the captain added. */
export const teamPhones = pgTable(
  "TeamPhone",
  {
    id: id(),
    teamId: text()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    /** The captain's own name for this person. */
    name: text().notNull(),
    phone: text(),
    /** Only for someone who hides their number. */
    whatsappPersonId: text().references(() => whatsappPeople.id, { onDelete: "cascade" }),
    createdAt: now(),
  },
  (table) => [
    uniqueIndex().on(table.teamId, table.phone),
    uniqueIndex().on(table.teamId, table.whatsappPersonId),
  ],
);

/** The messages that the app has seen, because Meta can send one twice. */
export const whatsappMessages = pgTable(
  "WhatsAppMessage",
  {
    /** Meta's own. */
    id: text().primaryKey(),
    createdAt: now(),
  },
  (table) => [index().on(table.createdAt)],
);

export const schedules = pgTable(
  "Schedule",
  {
    id: id(),
    beginTimestamp: time().notNull(),
    /** Only a target: people play longer when the court is free. A reservation's end is a hard limit. */
    endTimestamp: time(),
    /** Booked with a reservation, a try without one with a walk-on court, and neither needs a court. */
    reservationId: text().references(() => reservations.id, { onDelete: "set null" }),
    walkOnCourtId: text().references(() => courtLocations.id, { onDelete: "set null" }),
    createdByUserId: userId().notNull(),
    /** With "either", it depends on who comes. */
    format: text().$type<Format>().notNull().default("either"),
    /** One for each link that lets a group join. Empty when there is none. */
    groupLinkHashes: text().array().notNull().default([]),
    /** Of the person who made the link, for the times in emails to those who joined. */
    groupLinkTimeZone: text(),
    /** The accounts and the people on WhatsApp who were removed. They cannot join again with a link. */
    groupLinkRemoved: text().array().notNull().default([]),
    /** With a team, someone who is not on it sees no names until the creator or the captain says yes. */
    teamId: text().references(() => teams.id),
  },
  (table) => [
    index().on(table.teamId),
    index().on(table.createdByUserId),
    index().on(table.reservationId),
    index().on(table.walkOnCourtId),
    index().using("gin", table.groupLinkHashes),
  ],
);

/** A player on a schedule: an account, someone on WhatsApp, or a guest who has only a name. */
export const confirmations = pgTable(
  "Confirmation",
  {
    id: id(),
    playerId: userId(),
    whatsappPersonId: text().references(() => whatsappPeople.id),
    /** What the person who added this player typed. On WhatsApp, the captain's name for them or their own. */
    guestName: text(),
    /** "confirmed" or "declined". Anything else means invited. */
    status: text(),
    /** The first to confirm get the places. Empty for those from before, who come first. */
    confirmedAt: timestamp({ withTimezone: true }),
    /**
     * Joined with the link of a team, and nobody has said yes to this person yet. It is apart from
     * `status`, because they are in line from their own yes on.
     */
    waitsForYes: boolean().notNull().default(false),
    scheduleId: text()
      .notNull()
      .references(() => schedules.id, { onDelete: "cascade" }),
  },
  (table) => [
    index().on(table.playerId),
    index().on(table.scheduleId),
    uniqueIndex().on(table.scheduleId, table.whatsappPersonId),
  ],
);

/** The links that a player got by email. */
export const invitations = pgTable(
  "Invitation",
  {
    id: id(),
    confirmationId: text()
      .notNull()
      .unique()
      .references(() => confirmations.id, { onDelete: "cascade" }),
    /** In small letters. Only the person who typed it sees it. */
    email: text().notNull(),
    /** One for each link that works: a later email about the same schedule has its own. */
    hashedSecrets: text().array().notNull(),
    /** Of the person who invited, for the times in emails. */
    timeZone: text().notNull(),
    /** False until the email service has taken the email. */
    sent: boolean().notNull().default(false),
    createdAt: now(),
  },
  (table) => [index().on(table.email), index().using("gin", table.hashedSecrets)],
);

/** One row for each email, for the limits. It stays when the player is removed. */
export const inviteEmails = pgTable(
  "InviteEmail",
  {
    id: id(),
    byUserId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scheduleId: text().notNull(),
    email: text().notNull(),
    kind: text().$type<"invite" | "movedUp" | "waits">().notNull(),
    createdAt: now(),
  },
  (table) => [index().on(table.byUserId, table.createdAt)],
);

/* Better Auth reads and writes the tables below. The names of the columns are its own. */

export const sessions = pgTable(
  "Session",
  {
    id: id(),
    token: text().notNull().unique(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ipAddress: text(),
    userAgent: text(),
    createdAt: now(),
    updatedAt: now(),
  },
  (table) => [index().on(table.userId)],
);

/** Empty until someone signs in another way than by email code. Better Auth needs it to exist. */
export const accounts = pgTable(
  "Account",
  {
    id: id(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    createdAt: now(),
    updatedAt: now(),
  },
  (table) => [index().on(table.userId)],
);

/** Sign-in codes, hashed. */
export const verifications = pgTable(
  "Verification",
  {
    id: id(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: now(),
    updatedAt: now(),
  },
  (table) => [index().on(table.identifier)],
);

export const rateLimits = pgTable("RateLimit", {
  id: id(),
  key: text().notNull().unique(),
  count: integer().notNull(),
  lastRequest: bigint({ mode: "number" }).notNull(),
});
