import { redirect } from "@tanstack/react-router";
import { getRequest, getRequestHeader } from "@tanstack/react-start/server";
import { sql } from "drizzle-orm";
import { withDb } from "../db/client.ts";
import { listUsers, type Db } from "../db/queries.ts";
import { CODE_MINUTES, createAuth } from "./create-auth.ts";
import { codeEmail, sendEmail, type EmailSettings } from "./email.ts";
import { getEnv } from "./env.ts";
import { isLocalHost } from "./local-host.ts";

const onLocalHost = () => isLocalHost(getRequestHeader("host") ?? null);

/** Two locks: the setting, which a deploy turns off, and the address of the request. */
const canUseSampleUsers = () => getEnv().DEV_SIGN_IN && onLocalHost();

export function emailSettings(): EmailSettings {
  const env = getEnv();
  return { url: env.RESEND_URL, key: env.RESEND_API_KEY, from: env.EMAIL_FROM, local: canUseSampleUsers() };
}

type Auth = ReturnType<typeof createAuth>;

/** One connection and one Better Auth for each piece of work, as in db/client.ts. */
export function withAuth<T>(work: (auth: Auth, db: Db) => Promise<T>) {
  const settings = emailSettings();
  return withDb((db) =>
    work(
      createAuth({
        db,
        origin: new URL(getRequest().url).origin,
        secret: getEnv().SESSION_SECRET,
        sendCode: (email, code) => sendEmail(settings, { to: email, ...codeEmail(code, CODE_MINUTES) }),
      }),
      db,
    ),
  );
}

async function readUser({ headers }: Request) {
  if (!headers.has("cookie")) return null;
  return (await withAuth((auth) => auth.api.getSession({ headers })))?.user ?? null;
}

/** A page calls several server functions in one request. They share one look at the session. */
const known = new WeakMap<Request, ReturnType<typeof readUser>>();

export function currentUser() {
  const request = getRequest();
  const user = known.get(request) ?? readUser(request);
  known.set(request, user);
  return user;
}

/** The person who asks. Sends a visitor to the sign-in page. */
export async function requireUser() {
  const user = await currentUser();
  if (!user) throw redirect({ to: "/login" });
  return user;
}

export const sampleUsers = async () => (canUseSampleUsers() ? withDb(listUsers) : []);

export async function signInAsSampleUser(email: string) {
  if (!canUseSampleUsers()) throw new Error("Sample users work only on localhost.");
  await withAuth(async (auth, db) => {
    // A new code replaces the last one, so two browser tests that sign in as one person take turns.
    // The lock ends with the connection.
    await db.execute(sql`select pg_advisory_lock(hashtext(${email}))`);
    const otp = await auth.api.createVerificationOTP({ body: { email, type: "sign-in" } });
    await auth.api.signInEmailOTP({ body: { email, otp }, headers: getRequest().headers });
  });
}

export const endSession = () => withAuth((auth) => auth.api.signOut({ headers: getRequest().headers }));
