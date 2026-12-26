import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useChanges } from "../components/changes.tsx";
import { Time } from "../components/time.tsx";
import { button, Heading, link, List, Loading } from "../components/ui.tsx";
import { getReservations } from "../server/reservations.functions.ts";

export const Route = createFileRoute("/reservations/")({
  loader: () => getReservations(),
  component: Reservations,
  pendingComponent: () => (
    <Page>
      <Loading />
    </Page>
  ),
});

const Page = ({ children }: { children: ReactNode }) => (
  <>
    <Heading title="Reservations">
      <Link to="/reservations/new" className={button}>
        New reservation
      </Link>
    </Heading>
    {children}
  </>
);

function Reservations() {
  const { shows } = useChanges();
  const reservations = Route.useLoaderData().filter(({ id }) => !shows("deleted", id));
  return (
    <Page>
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
    </Page>
  );
}
