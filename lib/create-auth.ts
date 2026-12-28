import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { emailOTP } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { connectInvitations, type Db } from "../db/queries.ts";
import { accounts, rateLimits, sessions, users, verifications } from "../db/schema.ts";
import { log } from "./log.ts";

export const CODE_MINUTES = 10;

const day = 24 * 60 * 60;

type Options = {
  db: Db;
  /** The app's address, such as https://example.com. Better Auth refuses calls from other sites. */
  origin: string;
  secret: string;
  sendCode: (email: string, code: string) => Promise<void>;
};

/**
 * Sign-in with a code by email. A new address makes a new account.
 * A person from the RedwoodJS app gets their old account, because the address is the same.
 */
export const createAuth = ({ db, origin, secret, sendCode }: Options) => {
  /** Better Auth logs a failed send, but still answers that all went well. */
  const notSent = new WeakSet<Request>();
  return betterAuth({
    baseURL: origin,
    secret,
    telemetry: { enabled: false },
    // Its own logger prints errors as they are, and those can hold an email address.
    logger: {
      log(level, message, ...details) {
        if (level === "error") log.error("auth.failed", details.find((it) => it instanceof Error) ?? message);
        else log.warn("auth.warning", { message });
      },
    },
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
        rateLimit: rateLimits,
      },
    }),
    databaseHooks: {
      // Only the code by email makes an account, so the address is this person's.
      user: { create: { after: ({ id, email }) => connectInvitations(db, id, email) } },
    },
    session: { expiresIn: 90 * day, updateAge: day },
    advanced: {
      // Better Auth turns this check off in tests, which would then prove nothing.
      disableOriginCheck: false,
      database: { generateId: () => crypto.randomUUID() },
      // Cloudflare sets this header, and a visitor cannot change it.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    // In the database, because a Worker does not remember one request in the next.
    rateLimit: {
      enabled: true,
      storage: "database",
      // For one address on the internet, which can be a home or a club with several people.
      customRules: {
        "/email-otp/send-verification-otp": { window: 60, max: 5 },
        "/sign-in/email-otp": { window: 60, max: 10 },
      },
    },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.request && notSent.has(ctx.request))
          throw new APIError("BAD_GATEWAY", { code: "NOT_SENT", message: "The email was not sent." });
      }),
    },
    plugins: [
      emailOTP({
        expiresIn: CODE_MINUTES * 60,
        storeOTP: "hashed",
        async sendVerificationOTP({ email, otp, type }, ctx) {
          if (type !== "sign-in") return;
          try {
            await sendCode(email, otp);
          } catch (error) {
            if (ctx?.request) notSent.add(ctx.request);
            throw error;
          }
        },
      }),
      // Must stay last.
      tanstackStartCookies(),
    ],
  });
};

/** Better Auth offers much more, such as passwords. Only these answer to the browser. */
const openPaths = ["/api/auth/email-otp/send-verification-otp", "/api/auth/sign-in/email-otp"];
export const isOpenPath = (path: string) => openPaths.includes(path);
