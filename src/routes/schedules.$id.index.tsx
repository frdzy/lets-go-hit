import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { aboutText } from "../../lib/about-text.ts";
import { useChanges } from "../components/changes.tsx";
import { CourtStatus } from "../components/court-line.tsx";
import { canManage, isNewGuest, Who, type Listed } from "../components/players.tsx";
import { SessionBar, type OpenPanel } from "../components/session-bar.tsx";
import { Clock, Distance, LongDay } from "../components/time.tsx";
import { button, link, plainButton } from "../components/ui.tsx";
import { WeekStrip } from "../components/week-strip.tsx";
import { getSchedule } from "../server/schedules.functions.ts";

export const Route = createFileRoute("/schedules/$id/")({
  loader: ({ params }) => getSchedule({ data: params.id }),
  component: function SessionPage() {
    const schedule = Route.useLoaderData();
    // A new one for each session, so that an open panel does not stay for the next.
    return <Session key={schedule.id} schedule={schedule} />;
  },
});

const directionsTo = (place: { name: string; address: string }) =>
  `https://www.google.com/maps/dir/?${new URLSearchParams({
    api: "1",
    destination: `${place.name}, ${place.address}`,
  })}`;

/**
 * One column at every size. First the week that the person came from, which opens into the day and the
 * time. Then where and who. The way back stays at the top of the screen, and what waits for the person at
 * the bottom.
 */
function Session({ schedule }: { schedule: Awaited<ReturnType<typeof getSchedule>> }) {
  const { withMyAnswer } = useChanges();
  const [now] = useState(() => new Date());
  const [open, setOpen] = useState<OpenPanel>(null);
  const {
    id,
    court,
    format,
    players,
    mine,
    captain,
    team,
    namesHidden,
    beginTimestamp: begin,
    endTimestamp: end,
    createdBy,
    groupLink,
  } = withMyAnswer(schedule);

  const about = aboutText({
    team: team && team.name,
    mine,
    organizer: createdBy,
    bookedBy: court.kind === "booked" ? court.bookedBy : null,
    namesHidden,
  });

  return (
    // The frame in __root.tsx makes room for a page with this mark.
    <div data-session className="flex min-h-dvh flex-col">
      <nav
        aria-label="Session"
        className="sticky top-0 z-1 border-b border-current/15 bg-white dark:bg-neutral-950"
      >
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4 font-medium">
          <Link to="/" className="flex h-12 items-center gap-1">
            <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor">
              <path d="M10 3 5 8l5 5" strokeWidth="2" />
            </svg>
            <span className={link}>Calendar</span>
          </Link>
          {mine && (
            <Link to="/schedules/$id/edit" params={{ id }} className={link}>
              Edit / Cancel
            </Link>
          )}
        </div>
      </nav>

      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pt-4 pb-8">
        <WeekStrip at={begin} now={now} court={court} format={format} players={players} />

        <div>
          <h1 className="text-[1.75rem] leading-9 font-semibold tracking-tight">
            <span className="block">
              <LongDay at={begin} now={now} />
            </span>
            <Clock at={begin} until={end} />
          </h1>
          <p className="mt-1">
            <Distance at={begin} now={now} />
          </p>
        </div>

        <div className="flex min-w-0 items-center justify-between gap-4 border-t border-current/15 pt-6">
          <div className="min-w-0 break-words">
            {court.kind === "needed" ? (
              <p className="text-xl font-semibold">No court yet</p>
            ) : (
              <>
                <p className="text-xl font-semibold">
                  <Link to="/court-locations/$id" params={{ id: court.id }} className={link}>
                    {court.name}
                  </Link>
                </p>
                <p>
                  <CourtStatus court={court} begin={begin} />
                </p>
              </>
            )}
          </div>
          {court.kind === "needed"
            ? mine && (
                <Link to="/schedules/$id/edit" params={{ id }} className={`${button} shrink-0`}>
                  Add a court
                </Link>
              )
            : court.address && (
                <a
                  href={directionsTo({ name: court.name, address: court.address })}
                  target="_blank"
                  rel="noreferrer"
                  className={`${plainButton} shrink-0`}
                >
                  Directions
                </a>
              )}
        </div>

        <div className="min-w-0 space-y-4">
          <Who
            format={format}
            players={players}
            // The bar tells the maker.
            showRoom={!mine}
            namesHidden={namesHidden}
            about={(player: Listed) => ({
              note:
                (mine || captain) && isNewGuest(player)
                  ? "guest"
                  : mine && player.status === "invited" && player.invitation && !player.invitation.sent
                    ? "email not sent"
                    : undefined,
              onPress: canManage(player, { mine, captain })
                ? () => setOpen({ kind: "player", id: player.id })
                : undefined,
            })}
          />
          {about && <p className="break-words">{about}</p>}
        </div>
      </div>

      <SessionBar
        scheduleId={id}
        team={team && team.name}
        {...{ begin, court, format, players, mine, captain, groupLink, open, setOpen }}
      />
    </div>
  );
}
