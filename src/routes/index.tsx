import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { z } from "zod";
import { isComing } from "../../lib/calendar.ts";
import { answersFor, formatName, statusText } from "../../lib/places.ts";
import { AnswerForm } from "../components/answer-form.tsx";
import { useChanges } from "../components/changes.tsx";
import { CourtLine } from "../components/court-line.tsx";
import { SmallCourt } from "../components/small-court.tsx";
import { Time } from "../components/time.tsx";
import { button, link, List, Loading, nameOr, pinned, plainButton, tab } from "../components/ui.tsx";
import { Weeks } from "../components/weeks.tsx";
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
    {/* The header in __root.tsx, this and the first week stay in place. Each has the height that the next starts at. */}
    <div data-calendar className={`-mt-3 mb-5 flex h-16 items-center justify-between gap-4 top-18 ${pinned}`}>
      <h1 className="text-2xl font-semibold">Calendar</h1>
      <Link to="/schedules/new" className={button}>
        New session
      </Link>
    </div>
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

type Session = NonNullable<Awaited<ReturnType<typeof getHome>>>["schedules"][number];

function Home() {
  const { shows, withMyAnswer } = useChanges();
  const { type } = Route.useSearch();
  const home = Route.useLoaderData();

  if (!home)
    return (
      <div className="space-y-6 py-12 text-center">
        <h1 className="text-3xl font-semibold">Let’s go play tennis</h1>
        <Link to="/login" className={button}>
          Get started
        </Link>
      </div>
    );

  const sessions = home.schedules.filter(({ id }) => !shows("deleted", id)).map(withMyAnswer);
  const list = type ? sessions : sessions.filter((each) => isComing(each.beginTimestamp, home.now));
  return (
    <Page>
      {!type && <Weeks sessions={sessions} now={home.now} />}
      {list.length === 0 ? (
        <p>No sessions yet</p>
      ) : (
        <List>
          {list.map((session) => (
            <Item key={session.id} session={session} canAct={!type} />
          ))}
        </List>
      )}
    </Page>
  );
}

function Item({ session, canAct }: { session: Session; canAct: boolean }) {
  const { id, beginTimestamp, endTimestamp, court, format, players, mine } = session;
  // The day that the person chose in the weeks above.
  const isChosen = useLocation({ select: ({ hash }) => hash === id });
  const isAsked = players.some(({ me, status }) => me && status === "invited");
  return (
    <li
      id={id}
      className={`flex scroll-mt-4 flex-wrap items-center gap-x-4 gap-y-2 py-3 ${
        isChosen ? "bg-green-800/15 dark:bg-green-300/20" : ""
      }`}
    >
      <SmallCourt court={court} format={format} players={players} className="w-12" />
      <div className="min-w-0 flex-1 basis-48 break-words">
        <Link to="/schedules/$id" params={{ id }} className={`${link} font-medium`}>
          <Time at={beginTimestamp} until={endTimestamp} />
        </Link>
        <div>
          <CourtLine court={court} begin={beginTimestamp} />
        </div>
        <div>
          {formatName[format]}:{" "}
          {players
            .map((player) => {
              const status = statusText(format, players, player);
              return `${nameOr(player.name)}${status === "confirmed" ? "" : ` (${status})`}`;
            })
            .join(", ")}
        </div>
      </div>
      {canAct && isAsked && (
        <AnswerForm
          id={id}
          answers={answersFor(format, players).filter(({ answer }) => answer === "confirmed")}
        />
      )}
      {canAct && mine && court.kind === "needed" && (
        <Link to="/schedules/$id/edit" params={{ id }} className={plainButton}>
          Add court
        </Link>
      )}
    </li>
  );
}
