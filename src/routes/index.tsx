import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { z } from "zod";
import { isComing } from "../../lib/calendar.ts";
import { answersFor, formatName, statusText } from "../../lib/places.ts";
import { AnswerForm } from "../components/answer-form.tsx";
import { BackToCalendar } from "../components/back-to-calendar.tsx";
import { useChanges } from "../components/changes.tsx";
import { CourtLine } from "../components/court-line.tsx";
import { Explainer } from "../components/explainer.tsx";
import { InviteToCourts } from "../components/invite-to-courts.tsx";
import { SmallCourt } from "../components/small-court.tsx";
import { Time } from "../components/time.tsx";
import { button, Heading, link, List, Loading, nameOr, plainButton } from "../components/ui.tsx";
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

/** The calendar shows what it is, so only a screen reader says it. */
const Title = ({ past }: { past: boolean }) =>
  past ? <Heading title="Past sessions" /> : <h1 className="sr-only">Calendar</h1>;

function Pending() {
  const { type } = Route.useSearch();
  // A visitor gets another start page, so do not promise a list yet.
  const isSignedIn = !!Root.useLoaderData();
  return (
    <>
      {isSignedIn && <Title past={!!type} />}
      <Loading />
    </>
  );
}

type Session = NonNullable<Awaited<ReturnType<typeof getHome>>>["schedules"][number];

function Home() {
  const { shows, withMyAnswer } = useChanges();
  const { type } = Route.useSearch();
  const home = Route.useLoaderData();

  if (!home) return <Welcome />;

  const sessions = home.schedules.filter(({ id }) => !shows("deleted", id)).map(withMyAnswer);
  const list = type ? sessions : sessions.filter((each) => isComing(each.beginTimestamp, home.now));
  return (
    <>
      <Title past={!!type} />
      {!type && (
        <BackToCalendar>
          <Weeks sessions={sessions} now={home.now} />
        </BackToCalendar>
      )}
      {!type && <InviteToCourts sessions={sessions} now={home.now} />}
      {list.length === 0 ? (
        <p>No sessions yet</p>
      ) : (
        // Room under the last one for the button that brings the calendar back
        <div className="pb-12">
          <List>
            {list.map((session) => (
              <Item key={session.id} session={session} canAct={!type} />
            ))}
          </List>
        </div>
      )}
    </>
  );
}

/** The start page for someone who is signed out. */
const Welcome = () => (
  <div className="mx-auto max-w-md space-y-5 text-center">
    <h1 className="text-4xl font-semibold tracking-tight">Got a court?</h1>
    <Explainer />
    <Link to="/login" search={{ next: "new" }} className={`${button} text-lg`}>
      Set up a game
    </Link>
  </div>
);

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
