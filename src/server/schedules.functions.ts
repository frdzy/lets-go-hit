import { redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { withDb } from "../../db/client.ts";
import * as queries from "../../db/queries.ts";
import { currentUser, requireUser } from "../../lib/auth.ts";
import { log } from "../../lib/log.ts";
import { tellingMovedUp } from "./moved-up.server.ts";
import { form, format, found, id, optionalText, time } from "./form.ts";

const input = z.object({ beginTimestamp: time, reservationId: optionalText, format });
const done = () => redirect({ to: "/", statusCode: 303 });

/** Null for a visitor. A person without a name gives one first, because other players see it. */
export const getHome = createServerFn()
  .validator(z.enum(["myUpcoming", "myPast"]))
  .handler(async ({ data }) => {
    const user = await currentUser();
    if (!user) return null;
    if (!user.name) throw redirect({ to: "/account" });
    return withDb((db) => queries.listSchedules(db, user.id, data));
  });

export const getSchedule = createServerFn()
  .validator(id)
  .handler(async ({ data }) => {
    const user = await requireUser();
    return found(await withDb((db) => queries.findSchedule(db, user.id, data)));
  });

export const getOpenReservations = createServerFn().handler(async () => {
  const user = await requireUser();
  return withDb((db) => queries.listOpenReservations(db, user.id));
});

export const addSchedule = createServerFn({ method: "POST" })
  .validator(form(input))
  .handler(async ({ data }) => {
    const user = await requireUser();
    found(await withDb((db) => queries.addSchedule(db, user.id, data)));
    throw done();
  });

export const updateSchedule = createServerFn({ method: "POST" })
  .validator(form(input.extend({ id })))
  .handler(async ({ data: { id, ...schedule } }) => {
    const user = await requireUser();
    // Doubles have more places than singles, so this can end someone's wait too.
    found(
      await withDb((db) => tellingMovedUp(db, id, (tx) => queries.updateSchedule(tx, user.id, id, schedule))),
    );
    throw done();
  });

export const deleteSchedule = createServerFn({ method: "POST" })
  .validator(form(z.object({ id })))
  .handler(async ({ data }) => {
    const user = await requireUser();
    found(await withDb((db) => queries.deleteSchedule(db, user.id, data.id)));
    throw done();
  });

/** A player with an account answers. A guest uses the link, see players.functions.ts. */
export const answerSchedule = createServerFn({ method: "POST" })
  .validator(form(z.object({ id, answer: z.enum(["confirmed", "declined"]) })))
  .handler(async ({ data }) => {
    const user = await requireUser();
    found(
      await withDb((db) =>
        tellingMovedUp(db, data.id, (tx) => queries.answerSchedule(tx, user.id, data.id, data.answer)),
      ),
    );
    log.info("player.answered", { scheduleId: data.id, answer: data.answer, by: "account" });
  });
