import { createFileRoute, Link } from "@tanstack/react-router";
import { button, Heading, link, List } from "../components/ui.tsx";
import { getCourts } from "../server/courts.functions.ts";

export const Route = createFileRoute("/court-locations/")({
  loader: () => getCourts(),
  component: Courts,
});

function Courts() {
  const courts = Route.useLoaderData();
  return (
    <>
      <Heading title="Courts">
        <Link to="/court-locations/new" className={button}>
          New court
        </Link>
      </Heading>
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
    </>
  );
}
