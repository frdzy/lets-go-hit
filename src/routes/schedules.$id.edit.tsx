import { createFileRoute, notFound } from "@tanstack/react-router";
import { DeleteButton } from "../components/delete-button.tsx";
import { ScheduleForm } from "../components/schedule-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getCourts } from "../server/courts.functions.ts";
import { deleteSchedule, getSchedule } from "../server/schedules.functions.ts";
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
    return (
      <>
        <Heading title="Edit session" />
        <ScheduleForm {...data} />
        <div className="mt-8 border-t border-current/15 pt-8">
          <DeleteButton id={data.schedule.id} name="this session" list="/" action={deleteSchedule} />
        </div>
      </>
    );
  },
});
