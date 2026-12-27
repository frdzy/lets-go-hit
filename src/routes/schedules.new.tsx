import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ScheduleForm } from "../components/schedule-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getCourts } from "../server/courts.functions.ts";

export const Route = createFileRoute("/schedules/new")({
  /** The day that the person chose in the calendar. */
  validateSearch: z.object({ day: z.iso.date().optional().catch(undefined) }),
  loader: () => getCourts(),
  component: function NewSession() {
    const { day } = Route.useSearch();
    return (
      <>
        <Heading title="New session" />
        <ScheduleForm courts={Route.useLoaderData()} day={day} />
      </>
    );
  },
});
