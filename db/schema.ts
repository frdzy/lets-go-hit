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

/**
 * The first six tables come from the RedwoodJS app and keep its names, so its data stays as it is.
 * A database from that app also has "UserCredential" and, in "User", the columns hashedPassword,
 * salt, resetToken, resetTokenExpiresAt and webAuthnChallenge. This app does not read them.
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

export const schedules = pgTable(
  "Schedule",
  {
    id: id(),
    beginTimestamp: time().notNull(),
    reservationId: text().references(() => reservations.id, { onDelete: "set null" }),
    createdByUserId: userId().notNull(),
  },
  (table) => [index().on(table.createdByUserId), index().on(table.reservationId)],
);

export const confirmations = pgTable(
  "Confirmation",
  {
    id: id(),
    playerId: userId().notNull(),
    /** "confirmed". Anything else means invited. */
    status: text(),
    scheduleId: text()
      .notNull()
      .references(() => schedules.id, { onDelete: "cascade" }),
  },
  (table) => [index().on(table.playerId), index().on(table.scheduleId)],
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
