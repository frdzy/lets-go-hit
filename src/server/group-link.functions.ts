import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { withDb } from "../../db/client.ts";
import * as queries from "../../db/queries.ts";
import { currentUser, requireUser } from "../../lib/auth.ts";
import { log } from "../../lib/log.ts";
import { chatLink } from "../../lib/whatsapp.ts";
import { form, found, id, nameProblem, text, timeZone, type Refused } from "./form.ts";
import { groupLink, tellWaiting } from "./moved-up.server.ts";
import { whatsappSettings } from "./whatsapp.server.ts";

const problems = {
  over: "This session has begun, so the link would not work.",
  links: "There are too many links. Turn them off, then make a new one.",
};

export const makeGroupLink = createServerFn({ method: "POST" })
  .validator(z.object({ scheduleId: id, timeZone }))
  .handler(
    async ({ data: { scheduleId, timeZone } }): Promise<Refused | { link: string; chat: string | null }> => {
      const user = await requireUser();
      const made = found(await withDb((db) => queries.makeGroupLink(db, user.id, scheduleId, timeZone)));
      if ("refused" in made) {
        log.info("group_link.refused", { scheduleId, reason: made.refused });
        return { problem: problems[made.refused] };
      }
      log.info("group_link.made", { scheduleId });
      const whatsapp = made.forTeam ? whatsappSettings() : null;
      return { link: groupLink(made.secret), chat: whatsapp && chatLink(whatsapp, made.secret) };
    },
  );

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
  .validator(z.object({ secret, name: text.optional(), is: z.enum(["same", "other"]).optional() }))
  .handler(async ({ data }): Promise<queries.Joined | Refused> => {
    const user = await requireUser();
    if (!user.name) {
      if (!data.name) return { problem: "What is your name?" };
      const refused = nameProblem(data.name);
      if (refused) return refused;
    }
    return withDb(async (db) => {
      if (!user.name && data.name) await queries.renameUser(db, user.id, data.name);
      const joined = await queries.joinWithGroupLink(db, user.id, data.secret, data.is);
      if ("scheduleId" in joined) {
        const { scheduleId, firstToWait } = joined;
        log.info("player.joined", { scheduleId, tookOverName: data.is === "same" });
        if (firstToWait) await tellWaiting(db, scheduleId, firstToWait);
        return { scheduleId };
      }
      log.info("player.not_joined", { reason: "refused" in joined ? joined.refused : "same_name" });
      return joined;
    });
  });
