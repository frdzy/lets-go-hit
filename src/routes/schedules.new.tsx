import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ScheduleForm } from "../components/schedule-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getCourts } from "../server/courts.functions.ts";
import { getTeams } from "../server/teams.functions.ts";

export const Route = createFileRoute("/schedules/new")({
  /** The day that the person chose in the calendar, or the team whose page they came from. */
  validateSearch: z.object({
    day: z.iso.date().optional().catch(undefined),
    team: z.string().optional().catch(undefined),
  }),
  loader: async () => {
    const [courts, teams] = await Promise.all([getCourts(), getTeams()]);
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
