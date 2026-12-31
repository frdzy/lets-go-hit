import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { withDb } from "../../db/client.ts";
import * as queries from "../../db/queries.ts";
import { currentUser, requireUser } from "../../lib/auth.ts";
import { log } from "../../lib/log.ts";
import { form, found, id, nameProblem, text, timeZone, type Refused } from "./form.ts";
import { groupLink, tellWaiting } from "./moved-up.server.ts";

const problems = {
  over: "This session has begun, so the link would not work.",
  links: "There are too many links. Turn them off under Edit / Cancel, then make a new one.",
};

const severalProblems = {
  over: "One of these sessions has begun. Load the page again.",
  links: "One of these sessions has too many links. Turn them off under Edit / Cancel, then try again.",
};

export const makeGroupLink = createServerFn({ method: "POST" })
  .validator(z.object({ scheduleId: id, timeZone }))
  .handler(async ({ data: { scheduleId, timeZone } }): Promise<Refused | { link: string }> => {
    const user = await requireUser();
    const made = found(await withDb((db) => queries.makeGroupLink(db, user.id, scheduleId, timeZone)));
    if ("refused" in made) {
      log.info("group_link.refused", { scheduleId, reason: made.refused });
      return { problem: problems[made.refused] };
    }
    log.info("group_link.made", { scheduleId });
    return { link: groupLink(made.secret) };
  });

/** One link for several sessions. Whoever opens it takes one of them. */
export const makeLinkForSeveral = createServerFn({ method: "POST" })
  .validator(z.object({ scheduleIds: z.array(id).min(1).max(100), timeZone }))
  .handler(async ({ data: { scheduleIds, timeZone } }): Promise<Refused | { link: string }> => {
    const user = await requireUser();
    const made = found(await withDb((db) => queries.makeLinkForSeveral(db, user.id, scheduleIds, timeZone)));
    if ("refused" in made) {
      log.info("group_link.refused", { sessions: scheduleIds.length, reason: made.refused });
      return { problem: severalProblems[made.refused] };
    }
    log.info("group_link.made", { sessions: scheduleIds.length });
    return { link: groupLink(made.secret) };
  });

export const turnOffGroupLink = createServerFn({ method: "POST" })
  .validator(form(z.object({ scheduleId: id })))
  .handler(async ({ data: { scheduleId } }) => {
    const user = await requireUser();
    found(await withDb((db) => queries.turnOffGroupLink(db, user.id, scheduleId)));
    log.info("group_link.off", { scheduleId });
  });

/* For someone with the link. POST, so the secret is not in an address. */

const secret = z.string().min(1).max(100);

export const readGroupLink = createServerFn({ method: "POST" })
  .validator(z.object({ secret }))
  .handler(async ({ data }) => {
    const user = await currentUser();
    return withDb((db) => queries.findGroupLink(db, user?.id ?? null, data.secret));
  });

/** `name` is only for an account that has none yet. */
export const joinGroup = createServerFn({ method: "POST" })
  .validator(
    z.object({
      secret,
      /** The session that the person chose, when the link is for several. */
      chosen: id.optional(),
      name: text.optional(),
      is: z.enum(["same", "other"]).optional(),
    }),
  )
  .handler(async ({ data }): Promise<queries.Joined | Refused> => {
    const user = await requireUser();
    if (!user.name) {
      if (!data.name) return { problem: "What is your name?" };
      const refused = nameProblem(data.name);
      if (refused) return refused;
    }
    return withDb(async (db) => {
      if (!user.name && data.name) await queries.renameUser(db, user.id, data.name);
      const joined = await queries.joinWithGroupLink(
        db,
        user.id,
        data.secret,
        data.is,
        undefined,
        data.chosen,
      );
      if ("scheduleId" in joined) {
        const { scheduleId, firstToWait } = joined;
        log.info("player.joined", { scheduleId, tookOverName: data.is === "same" });
        if (firstToWait) await tellWaiting(db, scheduleId, user.id);
        return { scheduleId };
      }
      log.info("player.not_joined", { reason: "refused" in joined ? joined.refused : "same_name" });
      return joined;
    });
  });
