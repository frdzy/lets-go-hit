import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { Time } from "../components/time.tsx";
import { button, Heading, link, List, nameOr } from "../components/ui.tsx";
import { getHome } from "../server/schedules.functions.ts";

export const Route = createFileRoute("/")({
  // The addresses of the old app, such as /?type=myPast.
  validateSearch: z.object({ type: z.enum(["myUpcoming", "myPast"]).optional().catch(undefined) }),
  loaderDeps: ({ search }) => ({ type: search.type ?? "myUpcoming" }),
  loader: ({ deps }) => getHome({ data: deps.type }),
  component: Home,
});

function Home() {
  const schedules = Route.useLoaderData();
  const { type = "myUpcoming" } = Route.useSearch();

  if (!schedules)
    return (
      <div className="space-y-6 py-12 text-center">
        <h1 className="text-3xl font-semibold">Let’s go play tennis</h1>
        <Link to="/login" className={button}>
          Get started
        </Link>
      </div>
    );

  return (
    <>
      <Heading title="Schedules">
        <Link to="/schedules/new" className={button}>
          New schedule
        </Link>
      </Heading>
      <div className="mb-4 flex gap-6">
        {(["myUpcoming", "myPast"] as const).map((each) => (
          <Link
            key={each}
            to="/"
            search={{ type: each === "myPast" ? each : undefined }}
            className={each === type ? link : undefined}
          >
            {each === "myPast" ? "Past" : "Upcoming"}
          </Link>
        ))}
      </div>
      {schedules.length === 0 ? (
        <p>No schedules yet</p>
      ) : (
        <List>
          {schedules.map((schedule) => (
            <li key={schedule.id} className="py-3">
              <Link to="/schedules/$id" params={{ id: schedule.id }} className={`${link} font-medium`}>
                <Time at={schedule.beginTimestamp} />
              </Link>
              {schedule.reservation && <div className="break-words">{schedule.reservation.court}</div>}
              <div className="break-words">
                {schedule.players
                  .map(({ name, confirmed }) => `${nameOr(name)}${confirmed ? "" : " (invited)"}`)
                  .join(", ")}
              </div>
            </li>
          ))}
        </List>
      )}
    </>
  );
}
