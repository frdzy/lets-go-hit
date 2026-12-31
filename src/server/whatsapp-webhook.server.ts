import { withDb } from "../../db/client.ts";
import * as queries from "../../db/queries.ts";
import { log } from "../../lib/log.ts";
import {
  helpReply,
  isFromMeta,
  isRightToken,
  readWebhook,
  refusals,
  sendWhatsApp,
  type Incoming,
} from "../../lib/whatsapp.ts";
import { tellingMovedUp, tellWaiting } from "./moved-up.server.ts";
import { tellOnWhatsApp, whatsappSettings } from "./whatsapp.server.ts";

const notFound = () => new Response("Not found", { status: 404 });

/** Meta asks this when someone types the address of the app there. */
export function checkWebhook(request: Request) {
  const settings = whatsappSettings();
  if (!settings) return notFound();
  const asked = new URL(request.url).searchParams;
  const isRight =
    asked.get("hub.mode") === "subscribe" && isRightToken(asked.get("hub.verify_token"), settings);
  log.info("whatsapp.checked", { isRight });
  return isRight
    ? new Response(asked.get("hub.challenge") ?? "")
    : new Response("Wrong token", { status: 403 });
}

/** Meta sends it again when the answer is not 200, so 200 also means "do not send this again". */
export async function receiveWebhook(request: Request) {
  const settings = whatsappSettings();
  if (!settings) return notFound();
  const body = new Uint8Array(await request.arrayBuffer());
  if (!isFromMeta(body, request.headers.get("x-hub-signature-256"), settings)) {
    log.warn("whatsapp.wrong_signature");
    return new Response("Wrong signature", { status: 403 });
  }
  let news;
  try {
    news = readWebhook(new TextDecoder().decode(body), settings);
  } catch (error) {
    // The next try would hold the same.
    log.error("whatsapp.unreadable", error);
    return new Response("ok");
  }
  for (const errorCode of news.failed) log.warn("whatsapp.not_delivered", { errorCode });
  if (!news.messages.length) return new Response("ok");
  const allDone = await withDb(async (db) => {
    let allDone = true;
    for (const message of news.messages) {
      if (!(await queries.isNewMessage(db, message.id))) continue;
      try {
        await answer(db, message);
      } catch (error) {
        log.error("whatsapp.message_failed", error);
        await queries.forgetMessage(db, message.id);
        allDone = false;
      }
    }
    return allDone;
  });
  return allDone ? new Response("ok") : new Response("Try again", { status: 500 });
}

/** Does what the person asked, and answers in the chat. */
async function answer(db: queries.Db, { from, asked }: Incoming) {
  const person = await queries.knowWriter(db, from);
  const reply = async (which: keyof typeof refusals | "help") => {
    log.info("whatsapp.answered", { with: which });
    try {
      await sendWhatsApp(whatsappSettings()!, person, which === "help" ? helpReply : refusals[which]);
    } catch (error) {
      log.error("whatsapp.failed", error, { news: which });
    }
  };

  if (asked.kind === "join") {
    const joined = await queries.joinOnWhatsApp(db, person, asked.secret);
    if ("refused" in joined) return reply(joined.refused);
    const { scheduleId, id, firstToWait } = joined;
    log.info("player.joined", { scheduleId, by: "whatsapp" });
    await tellOnWhatsApp(db, id, "status");
    if (firstToWait) await tellWaiting(db, scheduleId, firstToWait);
    return;
  }
  if (asked.kind === "answer") {
    const { scheduleId, answer } = asked;
    const id = await tellingMovedUp(db, scheduleId, (tx) =>
      queries.answerOnWhatsApp(tx, person.id, scheduleId, answer),
    );
    if (!id) return reply("over");
    log.info("player.answered", { scheduleId, answer, by: "whatsapp" });
    await tellOnWhatsApp(db, id, "status");
    return;
  }
  // Anything else is a question about how things stand.
  const next = await queries.nextOnWhatsApp(db, person.id);
  if (next) await tellOnWhatsApp(db, next, "status");
  else await reply("help");
}
