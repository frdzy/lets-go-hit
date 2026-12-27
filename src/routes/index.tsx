import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { z } from "zod";
import { useChanges } from "../components/changes.tsx";
import { Time } from "../components/time.tsx";
import { button, Heading, link, List, Loading, nameOr, tab } from "../components/ui.tsx";
import { formatName, statusText } from "../../lib/places.ts";
import { getHome } from "../server/schedules.functions.ts";
import { Route as Root } from "./__root.tsx";

export const Route = createFileRoute("/")({
  // The addresses of the old app. All but /?type=myPast show what comes next.
  validateSearch: z.object({ type: z.literal("myPast").optional().catch(undefined) }),
  loaderDeps: ({ search }) => ({ type: search.type ?? ("myUpcoming" as const) }),
  loader: ({ deps }) => getHome({ data: deps.type }),
  component: Home,
  pendingComponent: Pending,
});

const Page = ({ children }: { children: ReactNode }) => (
  <>
    <Heading title="Schedules">
      <Link to="/schedules/new" className={button}>
        New schedule
      </Link>
    </Heading>
    <div className="mb-4 flex gap-1">
      {([undefined, "myPast"] as const).map((type) => (
        <Link key={type ?? ""} to="/" search={{ type }} activeOptions={{ exact: true }} className={tab}>
          {type ? "Past" : "Upcoming"}
        </Link>
      ))}
    </div>
    {children}
  </>
);

function Pending() {
  // A visitor gets another start page, so do not promise a list yet.
  return Root.useLoaderData() ? (
    <Page>
      <Loading />
    </Page>
  ) : (
    <Loading />
  );
}

function Home() {
  const { shows, withMyAnswer } = useChanges();
  const schedules = Route.useLoaderData()
    ?.filter(({ id }) => !shows("deleted", id))
    .map(withMyAnswer);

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
    <Page>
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
                {formatName[schedule.format]}:{" "}
                {schedule.players
                  .map((player) => {
                    const status = statusText(schedule.format, schedule.players, player);
                    return `${nameOr(player.name)}${status === "confirmed" ? "" : ` (${status})`}`;
                  })
                  .join(", ")}
              </div>
            </li>
          ))}
        </List>
      )}
    </Page>
  );
}
