import { redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { withDb } from "../../db/client.ts";
import * as queries from "../../db/queries.ts";
import { requireUser } from "../../lib/auth.ts";
import { form, found, id, optionalText, text } from "./form.ts";

const input = z.object({ name: text, address: optionalText, notes: optionalText });
const done = () => redirect({ to: "/court-locations", statusCode: 303 });

export const getCourts = createServerFn().handler(async () => {
  const user = await requireUser();
  return withDb((db) => queries.listCourts(db, user.id));
});

export const getCourt = createServerFn()
  .validator(id)
  .handler(async ({ data }) => {
    const user = await requireUser();
    return found(await withDb((db) => queries.findCourt(db, user.id, data)));
  });

export const addCourt = createServerFn({ method: "POST" })
  .validator(form(input))
  .handler(async ({ data }) => {
    const user = await requireUser();
    await withDb((db) => queries.addCourt(db, user.id, data));
    throw done();
  });

export const updateCourt = createServerFn({ method: "POST" })
  .validator(form(input.extend({ id })))
  .handler(async ({ data: { id, ...court } }) => {
    const user = await requireUser();
    found(await withDb((db) => queries.updateCourt(db, user.id, id, court)));
    throw done();
  });

export const deleteCourt = createServerFn({ method: "POST" })
  .validator(form(z.object({ id })))
  .handler(async ({ data }) => {
    const user = await requireUser();
    found(await withDb((db) => queries.deleteCourt(db, user.id, data.id)));
    throw done();
  });
