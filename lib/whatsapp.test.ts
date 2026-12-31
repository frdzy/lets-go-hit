import { createHmac } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { newSecret } from "./secret.ts";
import {
  chatLink,
  isFromMeta,
  isRightToken,
  readWebhook,
  sendWhatsApp,
  sessionReply,
  type SessionDetails,
} from "./whatsapp.ts";

afterEach(() => vi.unstubAllGlobals());

const numberId = "1000";
const webhook = (value: object, to = numberId) =>
  JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: "1",
        changes: [
          {
            field: "messages",
            value: { messaging_product: "whatsapp", metadata: { phone_number_id: to }, ...value },
          },
        ],
      },
    ],
  });
const from = { from: "14155550123", from_user_id: "US.1", id: "wamid.1", timestamp: "1798435888" };
const contacts = [{ profile: { name: "Nia" }, wa_id: "14155550123", user_id: "US.1" }];
const read = (message: object, others: object = { contacts }) =>
  readWebhook(webhook({ messages: [{ ...from, ...message }], ...others }), { numberId }).messages;

test("the link opens the chat with a text that the app can read again", () => {
  for (let i = 0; i < 50; i++) {
    const secret = newSecret();
    const link = new URL(chatLink({ number: "15550001111" }, secret));
    expect(link.origin + link.pathname).toBe("https://wa.me/15550001111");
    const body = link.searchParams.get("text")!;
    expect(read({ type: "text", text: { body } })).toEqual([
      {
        id: "wamid.1",
        from: { phone: "14155550123", metaUserId: "US.1", name: "Nia" },
        asked: { kind: "join", secret },
      },
    ]);
  }
});

test("reads a button, and takes everything else as a question", () => {
  const button = (id: string) =>
    read({ type: "interactive", interactive: { type: "button_reply", button_reply: { id, title: "x" } } });
  expect(button("declined:some-id")[0]!.asked).toEqual({
    kind: "answer",
    answer: "declined",
    scheduleId: "some-id",
  });
  expect(button("something else")[0]!.asked).toEqual({ kind: "other" });
  expect(read({ type: "text", text: { body: "Code: short" } })[0]!.asked).toEqual({ kind: "other" });
  expect(read({ type: "image", image: {} })[0]!.asked).toEqual({ kind: "other" });
});

test("says nothing to an emoji, to news about an account, or for another number", () => {
  for (const type of ["reaction", "system", "unsupported"]) expect(read({ type })).toEqual([]);
  const message = { ...from, type: "text", text: { body: "Hi" } };
  expect(readWebhook(webhook({ messages: [message] }, "2000"), { numberId }).messages).toEqual([]);
});

test("someone can hide their number, and a name cannot advertise", () => {
  const hidden = { contacts: [{ profile: { name: "win.example.com" }, user_id: "US.1" }] };
  const [message] = read({ from: undefined, type: "text", text: { body: "Hi" } }, hidden);
  expect(message!.from).toEqual({ phone: null, metaUserId: "US.1", name: "WhatsApp player" });
});

test("reads why a message did not arrive", () => {
  const statuses = [
    { id: "a", status: "delivered" },
    { id: "b", status: "failed", errors: [{ code: 131047, title: "Too late" }] },
  ];
  expect(readWebhook(webhook({ statuses }), { numberId })).toEqual({ messages: [], failed: [131047] });
});

test("only Meta can write, because only Meta knows the app secret", () => {
  const body = new TextEncoder().encode('{"entry":[]}');
  const sign = (secret: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  const settings = { appSecret: "right" };
  expect(isFromMeta(body, sign("right"), settings)).toBe(true);
  expect(isFromMeta(body, sign("wrong"), settings)).toBe(false);
  expect(isFromMeta(new TextEncoder().encode("{}"), sign("right"), settings)).toBe(false);
  expect(isFromMeta(body, null, settings)).toBe(false);
  expect(isRightToken("token", { verifyToken: "token" })).toBe(true);
  expect(isRightToken("other", { verifyToken: "token" })).toBe(false);
});

const details: SessionDetails = {
  createdBy: "Olive",
  beginTimestamp: new Date("2026-12-29T23:00:00Z"),
  format: "singles",
  court: { kind: "needed" },
  namesHidden: false,
  players: [
    { name: "Olive", status: "confirmed", me: false },
    { name: "Nia", status: "confirmed", me: true },
  ],
};
const zone = "America/New_York";

test("the reply says where the person stands, and offers the other answer", () => {
  expect(sessionReply("status", details, zone, "s1")).toEqual({
    text: "You’re in.\n\nTue, Dec 29, 6:00 PM EST\nSingles: Olive, Nia",
    button: { id: "declined:s1", title: "Can’t make it" },
  });
  const players = [details.players[0]!, { name: "Gus", status: "confirmed" as const, me: false }];
  const waitlist = { ...details, players: [...players, details.players[1]!] };
  expect(sessionReply("status", waitlist, zone, "s1").text).toContain("You’re number 1 on the waitlist.");
  const out = { ...details, players: [...players, { ...details.players[1]!, status: "declined" as const }] };
  expect(sessionReply("status", out, zone, "s1")).toMatchObject({
    text: expect.stringMatching(/^OK, you’re out\./),
    button: { id: "confirmed:s1", title: "Join the waitlist" },
  });
});

test("before the yes the reply says what is missing, and after it who plays", () => {
  const hidden = {
    ...details,
    createdBy: "Aces",
    namesHidden: true,
    players: [{ ...details.players[0]!, name: "Player" }, details.players[1]!],
  };
  const { text } = sessionReply("status", hidden, zone, "s1");
  expect(text).toContain("Singles: Player, Nia");
  expect(text).toContain("Only the team sees names. On the team? Ask the captain to add you.");
  expect(text).not.toContain("Olive");
  expect(sessionReply("gotYes", details, zone, "s1").text).toMatch(
    /^You can see who plays now\. You’re in\.[^]*Olive/,
  );
});

test("sends to the number, or to Meta's ID when the number is hidden", async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));
  vi.stubGlobal("fetch", fetch);
  const settings = { url: "https://graph.example.com/v1", numberId, accessToken: "token" };
  const sent = () => JSON.parse(String(fetch.mock.lastCall![1].body));
  await sendWhatsApp(settings, { phone: "14155550123", metaUserId: "US.1" }, { text: "Hi" });
  expect(fetch.mock.lastCall![0]).toBe("https://graph.example.com/v1/1000/messages");
  expect(sent()).toMatchObject({ to: "14155550123", type: "text", text: { body: "Hi" } });
  expect(sent()).not.toHaveProperty("recipient");
  const button = { id: "declined:s1", title: "Can’t make it" };
  await sendWhatsApp(settings, { phone: null, metaUserId: "US.1" }, { text: "Hi", button });
  expect(sent()).toMatchObject({ recipient: "US.1", type: "interactive" });
  expect(sent().interactive.action.buttons).toEqual([{ type: "reply", reply: button }]);
});

test("a refusal by Meta names the error, and not the person", async () => {
  const answer = { error: { code: 131030, message: "14155550123 is not on the list" } };
  vi.stubGlobal("fetch", async () => Response.json(answer, { status: 400 }));
  const send = sendWhatsApp(
    { url: "https://graph.example.com", numberId, accessToken: "token" },
    { phone: "14155550123", metaUserId: null },
    { text: "Hi" },
  );
  await expect(send).rejects.toThrow(/^Meta answered 400, error 131030$/);
});
