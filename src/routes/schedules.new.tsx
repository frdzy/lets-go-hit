import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { ScheduleForm } from "../components/schedule-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getMe } from "../server/account.functions.ts";
import { getCourts } from "../server/courts.functions.ts";
import { getTeams } from "../server/teams.functions.ts";

export const Route = createFileRoute("/schedules/new")({
  /** The day that the person chose in the calendar, or the team whose page they came from. */
  validateSearch: z.object({
    day: z.iso.date().optional().catch(undefined),
    team: z.string().optional().catch(undefined),
  }),
  loader: async () => {
    // Asks again, because the page around it can still have the person from before they gave a name.
    const [courts, teams, me] = await Promise.all([getCourts(), getTeams(), getMe()]);
    // Other players see the name, so it comes first.
    if (me && !me.name) throw redirect({ to: "/account", search: { next: "new" } });
    return { courts, teams };
  },
  component: function NewSession() {
    const { day, team } = Route.useSearch();
    return (
      <>
        <Heading title="New session" />
        <ScheduleForm {...Route.useLoaderData()} day={day} teamId={team} />
      </>
    );
  },
});
