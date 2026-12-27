import { getRequest } from "@tanstack/react-start/server";
import * as queries from "../../db/queries.ts";
import { emailSettings } from "../../lib/auth.ts";
import { movedUpEmail, sendEmail } from "../../lib/email.ts";
import { log } from "../../lib/log.ts";

/** After #, so that the browser does not send it: no log of the page's address holds it. */
export const inviteLink = (secret: string) => `${new URL(getRequest().url).origin}/invites#${secret}`;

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
      const link = await queries.inviteMovedUp(db, id);
      const details = link && (await queries.findInvite(db, link.secret));
      if (!details) {
        log.info("moved_up.no_email", { scheduleId });
        continue;
      }
      await sendEmail(emailSettings(), {
        to: link.email,
        ...movedUpEmail(details, link.timeZone, inviteLink(link.secret)),
      });
      log.info("moved_up.sent", { scheduleId });
    } catch (error) {
      log.error("moved_up.failed", error, { scheduleId });
    }
  }
  return result;
}
