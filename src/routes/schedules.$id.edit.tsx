import { createFileRoute, notFound } from "@tanstack/react-router";
import { ScheduleForm } from "../components/schedule-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getOpenReservations, getSchedule } from "../server/schedules.functions.ts";

export const Route = createFileRoute("/schedules/$id/edit")({
  loader: async ({ params }) => {
    const [schedule, open] = await Promise.all([getSchedule({ data: params.id }), getOpenReservations()]);
    if (!schedule.mine) throw notFound();
    return { schedule, open };
  },
  component: function EditSchedule() {
    return (
      <>
        <Heading title="Edit schedule" />
        <ScheduleForm {...Route.useLoaderData()} />
      </>
    );
  },
});
