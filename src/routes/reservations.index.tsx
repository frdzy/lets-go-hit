import { createFileRoute, Link } from "@tanstack/react-router";
import { Time } from "../components/time.tsx";
import { button, Heading, link, List } from "../components/ui.tsx";
import { getReservations } from "../server/reservations.functions.ts";

export const Route = createFileRoute("/reservations/")({
  loader: () => getReservations(),
  component: Reservations,
});

function Reservations() {
  const reservations = Route.useLoaderData();
  return (
    <>
      <Heading title="Reservations">
        <Link to="/reservations/new" className={button}>
          New reservation
        </Link>
      </Heading>
      {reservations.length === 0 ? (
        <p>No reservations yet</p>
      ) : (
        <List>
          {reservations.map(({ id, beginTimestamp, endTimestamp, court }) => (
            <li key={id} className="py-3 break-words">
              <Link to="/reservations/$id" params={{ id }} className={`${link} font-medium`}>
                <Time at={beginTimestamp} until={endTimestamp} />
              </Link>
              <div>{court}</div>
            </li>
          ))}
        </List>
      )}
    </>
  );
}
