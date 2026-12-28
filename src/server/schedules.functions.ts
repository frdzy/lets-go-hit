import { redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { withDb } from "../../db/client.ts";
import * as queries from "../../db/queries.ts";
import { currentUser, requireUser } from "../../lib/auth.ts";
import { log } from "../../lib/log.ts";
import { tellingMovedUp } from "./moved-up.server.ts";
import { form, format, found, id, optionalId, optionalTime, time, type Refused } from "./form.ts";

const base = z.object({ beginTimestamp: time, endTimestamp: optionalTime, format, teamId: optionalId });
const input = z.discriminatedUnion("court", [
  base.extend({ court: z.literal("needed") }),
  base.extend({ court: z.literal("walkOn"), courtLocationId: id }),
  base.extend({ court: z.literal("booked"), courtLocationId: id, bookedFrom: time, bookedUntil: time }),
]);

function courtOf(data: z.output<typeof input>): queries.CourtChoice {
  if (data.court === "needed") return { kind: "needed" };
  const { courtLocationId } = data;
  if (data.court === "walkOn") return { kind: "walkOn", courtLocationId };
  return {
    kind: "booked",
    courtLocationId,
    beginTimestamp: data.bookedFrom,
    endTimestamp: data.bookedUntil,
  };
}

/** What to say when an end is not after its begin. */
function problemWith(data: z.output<typeof input>): Refused | null {
  if (data.endTimestamp && data.endTimestamp <= data.beginTimestamp)
    return { problem: "The session must end after it begins." };
  if (data.court === "booked" && data.bookedUntil <= data.bookedFrom)
    return { problem: "The court must be booked until after it begins." };
  return null;
}

const toSchedule = (data: z.output<typeof input>): queries.ScheduleInput => ({
  beginTimestamp: data.beginTimestamp,
  endTimestamp: data.endTimestamp,
  format: data.format,
  court: courtOf(data),
  teamId: data.teamId,
});

/** The page of the session, where its maker adds the other players. */
const open = (id: string) => redirect({ to: "/schedules/$id", params: { id }, statusCode: 303 });

/** Null for a visitor. A person without a name gives one first, because other players see it. */
export const getHome = createServerFn()
  .validator(z.enum(["myUpcoming", "myPast"]))
  .handler(async ({ data }) => {
    const user = await currentUser();
    if (!user) return null;
    if (!user.name) throw redirect({ to: "/account" });
    const now = new Date();
    return { now, schedules: await withDb((db) => queries.listSchedules(db, user.id, data, now)) };
  });

export const getSchedule = createServerFn()
  .validator(id)
  .handler(async ({ data }) => {
    const user = await requireUser();
    return found(await withDb((db) => queries.findSchedule(db, user.id, data)));
  });

export const addSchedule = createServerFn({ method: "POST" })
  .validator(form(input))
  .handler(async ({ data }): Promise<Refused> => {
    const user = await requireUser();
    const refused = problemWith(data);
    if (refused) return refused;
    const id = found(await withDb((db) => queries.addSchedule(db, user.id, toSchedule(data))));
    log.info("schedule.added", { scheduleId: id, court: data.court, team: !!data.teamId });
    throw open(id);
  });

export const updateSchedule = createServerFn({ method: "POST" })
  .validator(form(input.and(z.object({ id }))))
  .handler(async ({ data }): Promise<Refused> => {
    const user = await requireUser();
    const refused = problemWith(data);
    if (refused) return refused;
    // Doubles have more places than singles, so this can end someone's wait too.
    found(
      await withDb((db) =>
        tellingMovedUp(db, data.id, (tx) => queries.updateSchedule(tx, user.id, data.id, toSchedule(data))),
      ),
    );
    log.info("schedule.changed", { scheduleId: data.id, court: data.court });
    throw open(data.id);
  });

export const deleteSchedule = createServerFn({ method: "POST" })
  .validator(form(z.object({ id })))
  .handler(async ({ data }) => {
    const user = await requireUser();
    found(await withDb((db) => queries.deleteSchedule(db, user.id, data.id)));
    log.info("schedule.deleted", { scheduleId: data.id });
    throw redirect({ to: "/", statusCode: 303 });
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
