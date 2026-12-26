import { createFileRoute, notFound } from "@tanstack/react-router";
import { ReservationForm } from "../components/reservation-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getCourts } from "../server/courts.functions.ts";
import { getReservation } from "../server/reservations.functions.ts";

export const Route = createFileRoute("/reservations/$id/edit")({
  loader: async ({ params }) => {
    const [reservation, courts] = await Promise.all([getReservation({ data: params.id }), getCourts()]);
    if (!reservation.mine) throw notFound();
    return { reservation, courts };
  },
  component: function EditReservation() {
    return (
      <>
        <Heading title="Edit reservation" />
        <ReservationForm {...Route.useLoaderData()} />
      </>
    );
  },
});
