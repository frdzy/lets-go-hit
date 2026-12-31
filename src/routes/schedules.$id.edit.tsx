import { createFileRoute, notFound } from "@tanstack/react-router";
import { CancelSession } from "../components/cancel-session.tsx";
import { TurnOffLink } from "../components/group-link.tsx";
import { ScheduleForm } from "../components/schedule-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getCourts } from "../server/courts.functions.ts";
import { getSchedule } from "../server/schedules.functions.ts";
import { getTeams } from "../server/teams.functions.ts";

export const Route = createFileRoute("/schedules/$id/edit")({
  loader: {
    // A field keeps the value that it starts with, so never start with old data.
    staleReloadMode: "blocking",
    handler: async ({ params }) => {
      const [schedule, courts, teams] = await Promise.all([
        getSchedule({ data: params.id }),
        getCourts(),
        getTeams(),
      ]);
      if (!schedule.mine) throw notFound();
      return { schedule, courts, teams };
    },
  },
  component: function EditSession() {
    const data = Route.useLoaderData();
    const { id, groupLink, players } = data.schedule;
    return (
      <>
        <Heading title="Edit session" />
        <ScheduleForm {...data} />
        <div className="mt-8 space-y-4 border-t border-current/15 pt-8">
          {groupLink && <TurnOffLink scheduleId={id} />}
          <CancelSession id={id} hasPlayers={players.some(({ me }) => !me)} />
        </div>
      </>
    );
  },
});
