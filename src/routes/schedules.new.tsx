import { createFileRoute } from "@tanstack/react-router";
import { ScheduleForm } from "../components/schedule-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getOpenReservations } from "../server/schedules.functions.ts";

export const Route = createFileRoute("/schedules/new")({
  loader: () => getOpenReservations(),
  component: function NewSchedule() {
    return (
      <>
        <Heading title="New schedule" />
        <ScheduleForm open={Route.useLoaderData()} />
      </>
    );
  },
});
