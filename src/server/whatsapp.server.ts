import * as queries from "../../db/queries.ts";
import { getEnv } from "../../lib/env.ts";
import { log } from "../../lib/log.ts";
import {
  removedReply,
  sendWhatsApp,
  sessionReply,
  type News,
  type Reply,
  type WhatsAppSettings,
} from "../../lib/whatsapp.ts";

/** Null when WhatsApp is off, also when only a part of its settings is there. */
export function whatsappSettings(): WhatsAppSettings | null {
  const env = getEnv();
  const settings = {
    number: env.WHATSAPP_NUMBER,
    numberId: env.WHATSAPP_NUMBER_ID,
    accessToken: env.WHATSAPP_ACCESS_TOKEN,
    appSecret: env.WHATSAPP_APP_SECRET,
    verifyToken: env.WHATSAPP_VERIFY_TOKEN,
  };
  // An empty app secret would make a signature that anyone can copy.
  return Object.values(settings).every(Boolean) ? { ...settings, url: env.WHATSAPP_URL } : null;
}

type Player = NonNullable<Awaited<ReturnType<typeof queries.whatsappPlayer>>>;

/** The message stays unsent when it fails. The change that it is about stays too. */
async function send({ scheduleId, to, canWrite }: Player, reply: Reply, news: string) {
  const settings = whatsappSettings();
  if (!settings || !canWrite) return log.info("whatsapp.not_sent", { scheduleId, news, canWrite });
  try {
    await sendWhatsApp(settings, to, reply);
    log.info("whatsapp.sent", { scheduleId, news });
  } catch (error) {
    log.error("whatsapp.failed", error, { scheduleId, news });
  }
}

/** Writes to a player who answers on WhatsApp. False for all others, who get an email in place of it. */
export async function tellOnWhatsApp(db: queries.Db, id: string, news: News) {
  const player = await queries.whatsappPlayer(db, id);
  if (!player) return false;
  const details = await queries.detailsFor(db, player);
  if (details) await send(player, sessionReply(news, details, player.timeZone, player.scheduleId), news);
  return true;
}

/** Someone who said "Can't make it" while they waited does not need to hear about the yes. */
export async function tellYes(db: queries.Db, ids: string[]) {
  for (const id of ids)
    if ((await queries.whatsappPlayer(db, id))?.isIn) await tellOnWhatsApp(db, id, "gotYes");
}

/** Call it before the player is gone, and call what it gives after that. */
export async function removedOnWhatsApp(db: queries.Db, id: string) {
  const player = await queries.whatsappPlayer(db, id);
  const details = player?.isIn ? await queries.detailsFor(db, player) : null;
  return async () => {
    if (player && details)
      await send(player, removedReply(details.beginTimestamp, player.timeZone), "removed");
  };
}
