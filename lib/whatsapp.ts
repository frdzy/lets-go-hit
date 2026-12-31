/**
 * Messages from and to people on WhatsApp, through Meta's WhatsApp Cloud API. It says who wrote,
 * so nobody needs a code. The app only answers: it never writes first.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { summaryOf, timeIn, type InviteDetails } from "./email.ts";
import { answersFor, arrange, type Answer } from "./places.ts";
import { isPlain } from "./plain-name.ts";

export type WhatsAppSettings = {
  /** The app's own number, as digits. */
  number: string;
  /** Meta's ID for that number. */
  numberId: string;
  accessToken: string;
  appSecret: string;
  verifyToken: string;
  url: string;
};

/* The link in the group */

/**
 * Opens the chat with this text already typed, so the person only presses send. The code is the secret
 * of the session's group link.
 */
export const chatLink = ({ number }: Pick<WhatsAppSettings, "number">, secret: string) =>
  `https://wa.me/${number}?text=${encodeURIComponent(`I’m in for tennis. Code: ${secret}`)}`;

const secretIn = (text: string) => /code:\s*([\w-]{22})(?![\w-])/i.exec(text)?.[1] ?? null;

/* What comes in */

const equal = (a: string, b: string) => {
  const [one, other] = [Buffer.from(a), Buffer.from(b)];
  return one.length === other.length && timingSafeEqual(one, other);
};

/** Meta asks this once, when someone types the address of the app there. */
export const isRightToken = (typed: string | null, { verifyToken }: Pick<WhatsAppSettings, "verifyToken">) =>
  typed !== null && equal(typed, verifyToken);

/** Without this check, anyone could send an answer for someone else. */
export const isFromMeta = (
  body: Uint8Array,
  signature: string | null,
  { appSecret }: Pick<WhatsAppSettings, "appSecret">,
) =>
  signature !== null &&
  equal(signature, `sha256=${createHmac("sha256", appSecret).update(body).digest("hex")}`);

const list = <T extends z.ZodType>(item: T) => z.array(item).default([]);
const webhook = z.object({
  entry: list(
    z.object({
      changes: list(
        z.object({
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }).optional(),
            contacts: list(
              z.object({
                profile: z.object({ name: z.string().default("") }).optional(),
                wa_id: z.string().optional(),
                user_id: z.string().optional(),
              }),
            ),
            messages: list(
              z.object({
                id: z.string(),
                type: z.string(),
                from: z.string().optional(),
                from_user_id: z.string().optional(),
                text: z.object({ body: z.string() }).optional(),
                interactive: z.object({ button_reply: z.object({ id: z.string() }).optional() }).optional(),
              }),
            ),
            statuses: list(
              z.object({ status: z.string(), errors: list(z.object({ code: z.number().optional() })) }),
            ),
          }),
        }),
      ),
    }),
  ),
});

export type Asked =
  | { kind: "join"; secret: string }
  | { kind: "answer"; answer: Answer; scheduleId: string }
  | { kind: "other" };
export type Incoming = {
  id: string;
  from: { phone: string | null; metaUserId: string | null; name: string };
  asked: Asked;
};

/** An emoji, or news about the account. The app has nothing to say to these. */
const silent = ["reaction", "system", "unsupported"];

const buttonId = (answer: Answer, scheduleId: string) => `${answer}:${scheduleId}`;
function pressed(id: string): Asked {
  const [, answer, scheduleId] = /^(confirmed|declined):(.+)$/.exec(id) ?? [];
  return answer && scheduleId ? { kind: "answer", answer: answer as Answer, scheduleId } : { kind: "other" };
}

/** People choose their own name on WhatsApp, and others see it. */
const cleanName = (name: string) => {
  const short = name.trim().slice(0, 60).trim();
  return short && isPlain(short) ? short : "WhatsApp player";
};

/** Reads what Meta sent. Throws when it has another shape. */
export function readWebhook(body: string, { numberId }: Pick<WhatsAppSettings, "numberId">) {
  const values = webhook
    .parse(JSON.parse(body))
    .entry.flatMap(({ changes }) => changes.map(({ value }) => value))
    // One app at Meta can have several numbers.
    .filter(({ metadata }) => metadata?.phone_number_id === numberId);
  const messages = values.flatMap(({ contacts, messages }) =>
    messages
      .filter(({ type, from, from_user_id }) => !silent.includes(type) && (from || from_user_id))
      .map((message): Incoming => {
        const { from, from_user_id, text, interactive } = message;
        const contact = contacts.find(
          ({ wa_id, user_id }) => (from && wa_id === from) || (from_user_id && user_id === from_user_id),
        );
        const secret = secretIn(text?.body ?? "");
        return {
          id: message.id,
          from: {
            phone: from ?? null,
            metaUserId: from_user_id ?? null,
            name: cleanName(contact?.profile?.name ?? ""),
          },
          asked: interactive?.button_reply
            ? pressed(interactive.button_reply.id)
            : secret
              ? { kind: "join", secret }
              : { kind: "other" },
        };
      }),
  );
  const failed = values.flatMap(({ statuses }) =>
    statuses.filter(({ status }) => status === "failed").map(({ errors }) => errors[0]?.code ?? null),
  );
  return { messages, failed };
}

/* What goes out */

export type Reply = { text: string; button?: { id: string; title: string } };

export type SessionDetails = InviteDetails & { namesHidden: boolean };

/** What the message is about. "status" is an answer, or a question about how things stand. */
export type News = "status" | "gotYes" | "movedUp";

/** One player's place in one session. It holds names only when `details` does. */
export function sessionReply(
  news: News,
  details: SessionDetails,
  timeZone: string,
  scheduleId: string,
): Reply {
  const { format, players, namesHidden } = details;
  const place = arrange(format, players).waiting.findIndex(({ me }) => me) + 1;
  const isIn = players.some(({ me, status }) => me && status === "confirmed");
  const where = !isIn ? "OK, you’re out." : place ? `You’re number ${place} on the waitlist.` : "You’re in.";
  const first = {
    status: where,
    gotYes: `You can see who plays now. ${where}`,
    movedUp: "A place opened up, so you’re off the waitlist and playing.",
  }[news];
  const [other] = answersFor(format, players);
  return {
    text: [
      first,
      summaryOf(details, timeZone),
      isIn &&
        namesHidden &&
        "Only the team sees names. On the team? Ask the captain to add you. Write to me here at any time to check who plays.",
    ]
      .filter(Boolean)
      .join("\n\n"),
    ...(other && { button: { id: buttonId(other.answer, scheduleId), title: other.label } }),
  };
}

/** For a no, and for someone whom the organizer removed. */
export const removedReply = (beginTimestamp: Date, timeZone: string): Reply => ({
  text: `You’re no longer on the list for tennis on ${timeIn(timeZone, beginTimestamp)}. Ask the organizer if you have a question.`,
});

export const refusals: Record<"gone" | "removed" | "crowded" | "over", Reply> = {
  gone: { text: "This link no longer works. Ask the person who sent it for a new one." },
  removed: { text: "You can’t join with this link. Ask the organizer for an invite." },
  crowded: { text: "The list for this session is full." },
  over: { text: "This session has begun, or you’re no longer on its list." },
};

export const helpReply: Reply = {
  text: "To play, open the link that the organizer put in your group, and press send.",
};

/** Meta takes a phone number in `to` and its own ID in `recipient`. */
export async function sendWhatsApp(
  { url, numberId, accessToken }: Pick<WhatsAppSettings, "url" | "numberId" | "accessToken">,
  { phone, metaUserId }: { phone: string | null; metaUserId: string | null },
  { text, button }: Reply,
) {
  const content = button
    ? {
        type: "interactive",
        interactive: {
          type: "button",
          body: { text },
          action: { buttons: [{ type: "reply", reply: button }] },
        },
      }
    : { type: "text", text: { body: text } };
  const response = await fetch(`${url}/${numberId}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...(phone ? { to: phone } : { recipient: metaUserId }),
      ...content,
    }),
  });
  if (response.ok) return;
  // The rest of the answer can hold the person's number.
  const { error } = (await response.json().catch(() => ({}))) as { error?: { code?: number } };
  throw new Error(`Meta answered ${response.status}, error ${error?.code ?? "unknown"}`);
}
