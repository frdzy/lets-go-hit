import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useChanges } from "../components/changes.tsx";
import { button, Heading, link, List, Loading } from "../components/ui.tsx";
import { getCourts } from "../server/courts.functions.ts";

export const Route = createFileRoute("/court-locations/")({
  loader: () => getCourts(),
  component: Courts,
  pendingComponent: () => (
    <Page>
      <Loading />
    </Page>
  ),
});

const Page = ({ children }: { children: ReactNode }) => (
  <>
    <Heading title="Courts">
      <Link to="/court-locations/new" className={button}>
        New court
      </Link>
    </Heading>
    {children}
  </>
);

function Courts() {
  const { shows } = useChanges();
  const courts = Route.useLoaderData().filter(({ id }) => !shows("deleted", id));
  return (
    <Page>
      {courts.length === 0 ? (
        <p>No courts yet</p>
      ) : (
        <List>
          {courts.map((court) => (
            <li key={court.id} className="py-3 break-words">
              <Link to="/court-locations/$id" params={{ id: court.id }} className={`${link} font-medium`}>
                {court.name}
              </Link>
              {court.address && <div>{court.address}</div>}
            </li>
          ))}
        </List>
      )}
    </Page>
  );
}
