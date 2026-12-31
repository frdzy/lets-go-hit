import { redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { withDb } from "../../db/client.ts";
import * as queries from "../../db/queries.ts";
import { currentUser, endSession, requireUser, sampleUsers, signInAsSampleUser } from "../../lib/auth.ts";
import { form, nameProblem, text } from "./form.ts";

/** The browser gets everything that this returns, so it picks each field. */
export const getMe = createServerFn().handler(async () => {
  const user = await currentUser();
  return user && { name: user.name, email: user.email };
});

export const getSampleUsers = createServerFn().handler(async () =>
  (await sampleUsers()).map(({ name, email }) => ({ name, email })),
);

export const signIn = createServerFn({ method: "POST" })
  .validator(form(z.object({ email: z.email() })))
  .handler(async ({ data }) => {
    await signInAsSampleUser(data.email);
    throw redirect({ to: "/", statusCode: 303 });
  });

export const signOut = createServerFn({ method: "POST" })
  .validator(form(z.object({})))
  .handler(async () => {
    await endSession();
    throw redirect({ to: "/", statusCode: 303 });
  });

export const saveName = createServerFn({ method: "POST" })
  .validator(form(z.object({ name: text, next: z.literal("new").optional() })))
  .handler(async ({ data }) => {
    const user = await requireUser();
    const refused = nameProblem(data.name);
    if (refused) return refused;
    await withDb((db) => queries.renameUser(db, user.id, data.name));
    if (data.next) throw redirect({ to: "/schedules/new", statusCode: 303 });
    throw redirect({ to: "/", statusCode: 303 });
  });
