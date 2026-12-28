import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import * as queries from "../db/queries.ts";
import { sessions, users, verifications } from "../db/schema.ts";
import { withTestDb } from "../tests/test-db.ts";
import { createAuth, isOpenPath } from "./create-auth.ts";

const origin = "https://example.com";

function setUp(db: queries.Db, changes: Partial<Parameters<typeof createAuth>[0]> = {}) {
  const codes: Record<string, string> = {};
  const auth = createAuth({
    db,
    origin,
    secret: "a".repeat(32),
    sendCode: async (email, code) => void (codes[email] = code),
    ...changes,
  });
  let visitor = 0;
  const post = (path: string, body: object, headers: Record<string, string> = {}) =>
    auth.handler(
      new Request(`${origin}/api/auth${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          "cf-connecting-ip": `192.0.2.${++visitor}`,
          ...headers,
        },
        body: JSON.stringify(body),
      }),
    );
  const askCode = (email: string, headers?: Record<string, string>) =>
    post("/email-otp/send-verification-otp", { email, type: "sign-in" }, headers);
  const signIn = (email: string, otp: string) => post("/sign-in/email-otp", { email, otp });
  const whoIs = async (response: Response) => {
    const cookie = response.headers
      .getSetCookie()
      .map((each) => each.split(";")[0])
      .join("; ");
    return (await auth.api.getSession({ headers: new Headers({ cookie }) }))?.user ?? null;
  };
  return { codes, askCode, signIn, whoIs };
}

test("a person from the old app gets their own account, whatever the letter size", () =>
  withTestDb(async (db) => {
    const [olive] = await db.insert(users).values({ email: "olive@example.com", name: "Olive" }).returning();
    const { codes, askCode, signIn, whoIs } = setUp(db);
    expect((await askCode("Olive@Example.com")).status).toBe(200);
    const response = await signIn("Olive@Example.com", codes["olive@example.com"]!);
    expect(await whoIs(response)).toMatchObject({ id: olive!.id, name: "Olive" });
    expect(await db.$count(users)).toBe(1);
  }));

test("a new address makes an account without a name", () =>
  withTestDb(async (db) => {
    const { codes, askCode, signIn, whoIs } = setUp(db);
    await askCode("new@example.com");
    const user = await whoIs(await signIn("new@example.com", codes["new@example.com"]!));
    expect(user).toMatchObject({ email: "new@example.com", name: "" });
    expect(user!.id).toMatch(/^[0-9a-f-]{36}$/);
  }));

test("a new account finds the schedules that its address was invited to", () =>
  withTestDb(async (db) => {
    const [olive] = await db.insert(users).values({ email: "olive@example.com", name: "Olive" }).returning();
    await queries.addSchedule(db, olive!.id, {
      beginTimestamp: new Date("2100-01-01"),
      court: { kind: "needed" },
    });
    const [schedule] = await queries.listSchedules(db, olive!.id, "myUpcoming");
    for (const name of ["new", "other"])
      await queries.invite(db, olive!.id, schedule!.id, {
        name,
        email: `${name}@example.com`,
        timeZone: "UTC",
      });

    const { codes, askCode, signIn, whoIs } = setUp(db);
    await askCode("New@example.com");
    const user = await whoIs(await signIn("New@example.com", codes["new@example.com"]!));
    const [found] = await queries.listSchedules(db, user!.id, "myUpcoming");
    expect(found!.players.map(({ name, me }) => [name, me])).toEqual([
      ["Olive", false],
      ["new", true],
      ["other", false],
    ]);
  }));

test("a code works once, only for its address, and is not readable in the database", () =>
  withTestDb(async (db) => {
    const { codes, askCode, signIn } = setUp(db);
    await askCode("ana@example.com");
    await askCode("bo@example.com");
    const code = codes["ana@example.com"]!;
    expect(JSON.stringify(await db.select().from(verifications))).not.toContain(code);
    if (code !== codes["bo@example.com"]) expect((await signIn("bo@example.com", code)).ok).toBe(false);
    expect((await signIn("ana@example.com", code)).ok).toBe(true);
    expect((await signIn("ana@example.com", code)).ok).toBe(false);
    expect(await db.$count(sessions)).toBe(1);
  }));

test("an old code and the fourth guess are refused", () =>
  withTestDb(async (db) => {
    const { codes, askCode, signIn } = setUp(db);
    await askCode("ana@example.com");
    await db.update(verifications).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await signIn("ana@example.com", codes["ana@example.com"]!)).ok).toBe(false);

    await askCode("bo@example.com");
    const right = codes["bo@example.com"]!;
    const wrong = right === "000000" ? "111111" : "000000";
    for (let i = 0; i < 3; i++) expect((await signIn("bo@example.com", wrong)).ok).toBe(false);
    expect((await signIn("bo@example.com", right)).ok).toBe(false);
  }));

test("an email that could not be sent is not called sent", () =>
  withTestDb(async (db) => {
    const { askCode } = setUp(db, { sendCode: () => Promise.reject(new Error("Resend answered 500")) });
    expect((await askCode("ana@example.com")).status).toBe(502);
  }));

test("one visitor cannot ask for many codes at once", () =>
  withTestDb(async (db) => {
    const { askCode } = setUp(db);
    const statuses = [];
    for (let i = 0; i < 7; i++)
      statuses.push((await askCode(`p${i}@example.com`, { "cf-connecting-ip": "198.51.100.7" })).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429]);
    expect((await askCode("other@example.com")).status).toBe(200);
  }));

test("a call from another site is refused", () =>
  withTestDb(async (db) => {
    const { codes, askCode } = setUp(db);
    const response = await askCode("ana@example.com", { origin: "https://evil.example", cookie: "x=1" });
    expect(response.status).toBe(403);
    expect(codes).toEqual({});
  }));

test("a session ends", () =>
  withTestDb(async (db) => {
    const { codes, askCode, signIn, whoIs } = setUp(db);
    await askCode("ana@example.com");
    const response = await signIn("ana@example.com", codes["ana@example.com"]!);
    const user = await whoIs(response);
    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(sessions.userId, user!.id));
    expect(await whoIs(response)).toBeNull();
  }));

test("only the two sign-in calls answer to the browser", () => {
  expect(isOpenPath("/api/auth/sign-in/email-otp")).toBe(true);
  expect(isOpenPath("/api/auth/sign-up/email")).toBe(false);
  expect(isOpenPath("/api/auth/update-user")).toBe(false);
});
