import { createFileRoute } from "@tanstack/react-router";
import { ReservationForm } from "../components/reservation-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getCourts } from "../server/courts.functions.ts";

export const Route = createFileRoute("/reservations/new")({
  loader: () => getCourts(),
  component: function NewReservation() {
    return (
      <>
        <Heading title="New reservation" />
        <ReservationForm courts={Route.useLoaderData()} />
      </>
    );
  },
});
