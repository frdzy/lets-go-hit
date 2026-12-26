import { createFileRoute, Link } from "@tanstack/react-router";
import { DeleteButton } from "../components/delete-button.tsx";
import { Time } from "../components/time.tsx";
import { button, Details, Heading, link, nameOr } from "../components/ui.tsx";
import { deleteReservation, getReservation } from "../server/reservations.functions.ts";

export const Route = createFileRoute("/reservations/$id/")({
  loader: ({ params }) => getReservation({ data: params.id }),
  component: Reservation,
});

function Reservation() {
  const { id, beginTimestamp, endTimestamp, ...reservation } = Route.useLoaderData();
  return (
    <>
      <Heading title="Reservation" />
      <Details
        rows={[
          ["Time", <Time key="time" at={beginTimestamp} until={endTimestamp} />],
          [
            "Court",
            <Link
              key="court"
              to="/court-locations/$id"
              params={{ id: reservation.courtLocationId }}
              className={link}
            >
              {reservation.court}
            </Link>,
          ],
          ["Reserved by", nameOr(reservation.byUser)],
        ]}
      />
      {reservation.mine && (
        <div className="flex gap-4">
          <Link to="/reservations/$id/edit" params={{ id }} className={button}>
            Edit
          </Link>
          <DeleteButton id={id} name="this reservation" list="/reservations" action={deleteReservation} />
        </div>
      )}
    </>
  );
}
