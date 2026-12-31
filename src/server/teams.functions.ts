import { redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { withDb } from "../../db/client.ts";
import * as queries from "../../db/queries.ts";
import { requireUser } from "../../lib/auth.ts";
import { log } from "../../lib/log.ts";
import { phoneFrom } from "../../lib/phone.ts";
import { form, found, id, nameProblem, text, type Refused } from "./form.ts";
import { tellYes, whatsappSettings } from "./whatsapp.server.ts";

const open = (id: string) => redirect({ to: "/teams/$id", params: { id }, statusCode: 303 });

export const getTeams = createServerFn().handler(async () => {
  const user = await requireUser();
  return withDb((db) => queries.listTeams(db, user.id));
});

export const getTeam = createServerFn()
  .validator(id)
  .handler(async ({ data }) => {
    const user = await requireUser();
    const team = found(await withDb((db) => queries.findTeam(db, user.id, data)));
    return { ...team, whatsapp: whatsappSettings() !== null };
  });

export const addTeam = createServerFn({ method: "POST" })
  .validator(form(z.object({ name: text })))
  .handler(async ({ data: { name } }): Promise<Refused> => {
    const user = await requireUser();
    const refused = nameProblem(name);
    if (refused) return refused;
    const teamId = await withDb((db) => queries.addTeam(db, user.id, name));
    log.info("team.added", { teamId });
    throw open(teamId);
  });

export const renameTeam = createServerFn({ method: "POST" })
  .validator(form(z.object({ id, name: text })))
  .handler(async ({ data: { id, name } }): Promise<Refused> => {
    const user = await requireUser();
    const refused = nameProblem(name);
    if (refused) return refused;
    found(await withDb((db) => queries.renameTeam(db, user.id, id, name)));
    log.info("team.renamed", { teamId: id });
    throw open(id);
  });

/** `id` is the member, not the account. */
export const removeMember = createServerFn({ method: "POST" })
  .validator(form(z.object({ teamId: id, id })))
  .handler(async ({ data: { teamId, id } }) => {
    const user = await requireUser();
    found(await withDb((db) => queries.removeMember(db, user.id, teamId, id)));
    log.info("team.member_removed", { teamId });
  });

/** Whoever writes from this number on WhatsApp needs no yes. */
export const addPhone = createServerFn({ method: "POST" })
  .validator(form(z.object({ teamId: id, name: text, phone: text })))
  .handler(async ({ data: { teamId, name, ...typed } }): Promise<Refused | undefined> => {
    const user = await requireUser();
    const refused = nameProblem(name);
    if (refused) return refused;
    const phone = phoneFrom(typed.phone);
    if (!phone)
      return { problem: "Check the number. Outside the US and Canada, begin with + and the country." };
    await withDb(async (db) =>
      tellYes(db, found(await queries.addPhone(db, user.id, teamId, { name, phone }))),
    );
    log.info("team.phone_added", { teamId });
  });

/** `id` is the entry on the list, not the person. */
export const removePhone = createServerFn({ method: "POST" })
  .validator(form(z.object({ teamId: id, id })))
  .handler(async ({ data: { teamId, id } }) => {
    const user = await requireUser();
    found(await withDb((db) => queries.removePhone(db, user.id, teamId, id)));
    log.info("team.phone_removed", { teamId });
  });
