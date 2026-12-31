import { getRequest } from "@tanstack/react-start/server";
import * as queries from "../../db/queries.ts";
import { emailSettings } from "../../lib/auth.ts";
import { movedUpEmail, sendEmail, waitsEmail } from "../../lib/email.ts";
import { log } from "../../lib/log.ts";
import { tellOnWhatsApp } from "./whatsapp.server.ts";

const origin = () => new URL(getRequest().url).origin;

/** After #, so that the browser does not send it: no log of the page's address holds it. */
export const inviteLink = (secret: string) => `${origin()}/invites#${secret}`;
export const groupLink = (secret: string) => `${origin()}/join#${secret}`;
const sessionLink = (scheduleId: string) => `${origin()}/schedules/${scheduleId}`;

/**
 * Makes a change to a schedule, then writes to everyone who got a place with it.
 * The change stays when an email fails, because the pages show the new place in any case.
 */
export async function tellingMovedUp<T>(
  db: queries.Db,
  scheduleId: string,
  change: (tx: queries.Db) => Promise<T>,
): Promise<T> {
  const { result, movedUp } = await queries.notingMoves(db, scheduleId, change);
  for (const id of movedUp) {
    try {
      if (await tellOnWhatsApp(db, id, "movedUp")) continue;
      const player = await queries.inviteMovedUp(db, id);
      const details = player && (await queries.detailsFor(db, player));
      if (!details) {
        log.info("moved_up.no_email", { scheduleId });
        continue;
      }
      const link = player.secret ? inviteLink(player.secret) : sessionLink(scheduleId);
      await sendEmail(emailSettings(), {
        to: player.email,
        ...movedUpEmail(details, player.timeZone, link),
      });
      log.info("moved_up.sent", { scheduleId });
    } catch (error) {
      log.error("moved_up.failed", error, { scheduleId });
    }
  }
  return result;
}

/** Tells the maker of a session that this player waits for a yes. The page of the session shows it too. */
export async function tellWaiting(db: queries.Db, scheduleId: string, id: string) {
  try {
    const waiting = await queries.noteWaiting(db, id);
    if (!waiting) return log.info("waits.no_email", { scheduleId });
    const { email, timeZone, scheduleId: _, ...person } = waiting;
    await sendEmail(emailSettings(), {
      to: email,
      ...waitsEmail(person, timeZone, sessionLink(scheduleId)),
    });
    log.info("waits.sent", { scheduleId });
  } catch (error) {
    log.error("waits.failed", error, { scheduleId });
  }
}
