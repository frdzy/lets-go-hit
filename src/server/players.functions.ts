import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { withDb } from "../../db/client.ts";
import * as queries from "../../db/queries.ts";
import { emailSettings, requireUser } from "../../lib/auth.ts";
import { inviteEmail, sendEmail } from "../../lib/email.ts";
import { log } from "../../lib/log.ts";
import { inviteLink, tellingMovedUp } from "./moved-up.server.ts";
import { removedOnWhatsApp, tellYes } from "./whatsapp.server.ts";
import { email, form, found, id, nameProblem, text, timeZone, type Refused } from "./form.ts";

/** `scheduleId` is the schedule, `id` one player on it. */
const player = z.object({ scheduleId: id, id });

const problems: Record<queries.Refusal, string> = {
  duplicate: "This person is in this session already.",
  limit: `You can send ${queries.inviteLimits.perDay} invites a day. Try again tomorrow.`,
  addressLimit: "This person got enough emails about this session. Ask them in another way.",
  over: "This session has begun, so the link would not work.",
};

export const addConfirmedName = createServerFn({ method: "POST" })
  .validator(form(z.object({ scheduleId: id, name: text })))
  .handler(async ({ data }): Promise<Refused | undefined> => {
    const user = await requireUser();
    const refused = nameProblem(data.name);
    if (refused) return refused;
    found(await withDb((db) => queries.addConfirmedName(db, user.id, data.scheduleId, data.name)));
    log.info("player.added", { scheduleId: data.scheduleId });
  });

/** The player stays when the email fails. The page then says "not sent", with "Send again". */
async function deliver(
  db: queries.Db,
  scheduleId: string,
  invited: queries.Invited,
  timeZone: string,
): Promise<Refused | undefined> {
  if ("refused" in invited) {
    log.info("invite.refused", { scheduleId, reason: invited.refused });
    return { problem: problems[invited.refused] };
  }
  const details = found(await queries.findInvite(db, invited.secret));
  const link = inviteLink(invited.secret);
  try {
    await sendEmail(emailSettings(), { to: invited.email, ...inviteEmail(details, timeZone, link) });
  } catch (error) {
    log.error("invite.failed", error, { scheduleId });
    return;
  }
  await queries.markSent(db, invited.id);
  log.info("invite.sent", { scheduleId });
}

export const invitePlayer = createServerFn({ method: "POST" })
  .validator(form(z.object({ scheduleId: id, name: text, email, timeZone })))
  .handler(async ({ data: { scheduleId, timeZone, ...person } }) => {
    const user = await requireUser();
    const refused = nameProblem(person.name);
    if (refused) return refused;
    return withDb(async (db) =>
      deliver(
        db,
        scheduleId,
        found(await queries.invite(db, user.id, scheduleId, { ...person, timeZone })),
        timeZone,
      ),
    );
  });

export const invitePlayerAgain = createServerFn({ method: "POST" })
  .validator(form(player.extend({ timeZone })))
  .handler(async ({ data: { scheduleId, id, timeZone } }) => {
    const user = await requireUser();
    return withDb(async (db) =>
      deliver(
        db,
        scheduleId,
        found(await queries.inviteAgain(db, user.id, scheduleId, id, timeZone)),
        timeZone,
      ),
    );
  });

export const removePlayer = createServerFn({ method: "POST" })
  .validator(form(player))
  .handler(async ({ data: { scheduleId, id } }) => {
    const user = await requireUser();
    await withDb(async (db) => {
      const tellRemoved = await removedOnWhatsApp(db, id);
      found(await tellingMovedUp(db, scheduleId, (tx) => queries.removePlayer(tx, user.id, scheduleId, id)));
      await tellRemoved();
    });
    log.info("player.removed", { scheduleId });
  });

/** The yes to someone who joined with the link of a team. Only its captain can add them to it as well. */
export const sayYes = createServerFn({ method: "POST" })
  .validator(form(player.extend({ toTeam: z.literal("true").optional() })))
  .handler(async ({ data: { scheduleId, id, toTeam } }) => {
    const user = await requireUser();
    await withDb(async (db) =>
      tellYes(db, found(await queries.sayYes(db, user.id, scheduleId, id, !!toTeam))),
    );
    log.info("player.got_yes", { scheduleId, toTeam: !!toTeam });
  });

export const addToTeam = createServerFn({ method: "POST" })
  .validator(form(player))
  .handler(async ({ data: { scheduleId, id } }) => {
    const user = await requireUser();
    await withDb(async (db) => tellYes(db, found(await queries.addToTeam(db, user.id, scheduleId, id))));
    log.info("team.member_added", { scheduleId });
  });

/** Phone invites do not exist yet. This only counts who wants them. */
export const wantPhoneInvite = createServerFn({ method: "POST" })
  .validator(z.object({ scheduleId: id }))
  .handler(async ({ data: { scheduleId } }) => {
    const user = await requireUser();
    found(await withDb((db) => queries.ownsSchedule(db, user.id, scheduleId)));
    log.info("invite.phone_wanted", { scheduleId });
  });

/* For someone with a link, who may have no account. POST, so the secret is not in an address. */

const secret = z.string().min(1).max(100);

export const readInvite = createServerFn({ method: "POST" })
  .validator(z.object({ secret }))
  .handler(({ data }) => withDb((db) => queries.findInvite(db, data.secret)));

export const answerInvite = createServerFn({ method: "POST" })
  .validator(z.object({ secret, answer: z.enum(["confirmed", "declined"]) }))
  .handler(({ data }) =>
    withDb(async (db) => {
      const player = await queries.invitedPlayer(db, data.secret, new Date());
      if (!player) return null;
      const { scheduleId } = player;
      const saved = await tellingMovedUp(db, scheduleId, (tx) =>
        queries.answerInvite(tx, data.secret, data.answer),
      );
      if (!saved) return null;
      log.info("player.answered", { scheduleId, answer: data.answer, by: "link" });
      return queries.findInvite(db, data.secret);
    }),
  );
