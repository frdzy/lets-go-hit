import { Link, useHydrated } from "@tanstack/react-router";
import { dayOf, isComing, threeWeeks } from "../../lib/calendar.ts";
import { markOf, type CourtKind, type Format, type Player } from "../../lib/places.ts";
import { SmallCourt } from "./small-court.tsx";
import { pinned } from "./ui.tsx";

type Session = {
  id: string;
  beginTimestamp: Date;
  format: Format;
  court: { kind: CourtKind };
  players: Player[];
};

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Noon, so no clock change can move it to another day. */
export const noon = (day: string) => new Date(`${day}T12:00`);
const long = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
export const short = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const cell = "flex min-h-14 flex-col items-center gap-1.5 rounded-md px-0.5 py-1";
const press = `${cell} hover:bg-current/5 active:opacity-75`;

export const Weekdays = ({ className }: { className?: string }) => (
  <thead className={className}>
    <tr>
      {weekdays.map((name) => (
        <th key={name} scope="col" abbr={name} className="pb-1 text-sm font-medium">
          <span aria-hidden>{name[0]}</span>
          <span className="sr-only">{name}</span>
        </th>
      ))}
    </tr>
  </thead>
);

/**
 * Three weeks with a small court for each session. A day with a session leads to it in the list, and an
 * empty one to a new session. This week is a table of its own, because it stays in place while the other
 * two and the list scroll under it. Only the browser knows which day it is, so the days fill in after it
 * loads.
 */
export function Weeks({ sessions, now }: { sessions: Session[]; now: Date }) {
  const today = useHydrated() ? dayOf(now) : null;
  const [first, ...others] = threeWeeks(today ?? "2000-01-01");
  const row = (week: string[], className?: string) => (
    <tr key={week[0]} className={className}>
      {week.map((day) => (
        <td
          key={day}
          aria-current={day === today ? "date" : undefined}
          className="p-0.5 align-top text-sm aria-[current=date]:font-semibold"
        >
          {today ? (
            <Day
              day={day}
              today={today}
              isFirst={day === first![0]}
              now={now}
              sessions={sessions.filter(({ beginTimestamp }) => dayOf(beginTimestamp) === day)}
            />
          ) : (
            <div className={cell} />
          )}
        </td>
      ))}
    </tr>
  );
  return (
    <>
      <div className={`top-34 border-b border-current/15 ${pinned}`}>
        <table className="w-full table-fixed">
          <caption className="sr-only">This week</caption>
          <Weekdays />
          <tbody>{row(first!, "border-t border-current/15")}</tbody>
        </table>
      </div>
      <table className="mb-8 w-full table-fixed">
        <caption className="sr-only">The two weeks after it</caption>
        <Weekdays className="sr-only" />
        <tbody className="divide-y divide-current/15">{others.map((week) => row(week))}</tbody>
      </table>
    </>
  );
}

function Day({
  day,
  today,
  isFirst,
  now,
  sessions,
}: {
  day: string;
  today: string;
  isFirst: boolean;
  now: Date;
  sessions: Session[];
}) {
  const tint = day === today ? "bg-green-800/15 text-green-900 dark:bg-green-300/20 dark:text-green-200" : "";
  // The first day and the first of a month also say which month it is.
  const number = (
    <span className="whitespace-nowrap">
      {isFirst || day.endsWith("-01") ? short.format(noon(day)) : Number(day.slice(8))}
    </span>
  );
  const [first] = sessions;
  if (!first)
    return day < today ? (
      <div className={cell}>{number}</div>
    ) : (
      <Link
        to="/schedules/new"
        search={{ day }}
        aria-label={`New session on ${long.format(noon(day))}`}
        className={`${press} ${tint}`}
      >
        {number}
      </Link>
    );

  const marks = sessions.map(({ court, format, players }) => markOf(court.kind, format, players).text);
  const props = {
    "aria-label": `${long.format(noon(day))}: ${marks.join("; ")}`,
    className: `${press} ${tint}`,
    children: (
      <>
        {number}
        {sessions.map(({ id, ...session }) => (
          <SmallCourt key={id} {...session} className="w-9" />
        ))}
      </>
    ),
  };
  // The list no longer has a session from earlier this week, so open the session itself.
  return isComing(first.beginTimestamp, now) ? (
    // Without the hash, each of these would count as the page that is open.
    <Link to="/" hash={first.id} activeOptions={{ includeHash: true }} {...props} />
  ) : (
    <Link to="/schedules/$id" params={{ id: first.id }} {...props} />
  );
}
