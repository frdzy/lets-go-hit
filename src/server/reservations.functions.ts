import { redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { withDb } from "../../db/client.ts";
import * as queries from "../../db/queries.ts";
import { requireUser } from "../../lib/auth.ts";
import { form, found, id, time } from "./form.ts";

const input = z.object({ beginTimestamp: time, endTimestamp: time, courtLocationId: id });
const done = () => redirect({ to: "/reservations", statusCode: 303 });

export const getReservations = createServerFn().handler(async () => {
  const user = await requireUser();
  return withDb((db) => queries.listReservations(db, user.id));
});

export const getReservation = createServerFn()
  .validator(id)
  .handler(async ({ data }) => {
    const user = await requireUser();
    return found(await withDb((db) => queries.findReservation(db, user.id, data)));
  });

export const addReservation = createServerFn({ method: "POST" })
  .validator(form(input))
  .handler(async ({ data }) => {
    const user = await requireUser();
    await withDb((db) => queries.addReservation(db, user.id, data));
    throw done();
  });

export const updateReservation = createServerFn({ method: "POST" })
  .validator(form(input.extend({ id })))
  .handler(async ({ data: { id, ...reservation } }) => {
    const user = await requireUser();
    found(await withDb((db) => queries.updateReservation(db, user.id, id, reservation)));
    throw done();
  });

export const deleteReservation = createServerFn({ method: "POST" })
  .validator(form(z.object({ id })))
  .handler(async ({ data }) => {
    const user = await requireUser();
    found(await withDb((db) => queries.deleteReservation(db, user.id, data.id)));
    throw done();
  });
