import { useHydrated } from "@tanstack/react-router";
import { dayOf, weeksTo } from "../../lib/calendar.ts";
import type { CourtKind, Format, Player } from "../../lib/places.ts";
import { SmallCourt } from "./small-court.tsx";
import { noon, short, Weekdays } from "./weeks.tsx";

/** The day in Greenwich, which the server and the browser agree on. */
const roughDay = (at: Date) => at.toISOString().slice(0, 10);
const roomFor = ["hidden", "h-22", "h-38"];

/**
 * This week with today, and the week of the session with its small court, as on the calendar. It shows
 * how far away the session is, so it goes away once that week is over. Only the browser knows which day
 * it is.
 */
export function WeekStrip({
  at,
  now,
  ...session
}: {
  at: Date;
  now: Date;
  court: { kind: CourtKind };
  format: Format;
  players: Player[];
}) {
  // Keeps the room for the weeks, so the rest of the page does not jump.
  if (!useHydrated()) return <div className={roomFor[weeksTo(roughDay(at), roughDay(now)).weeks.length]} />;
  const [day, today] = [dayOf(at), dayOf(now)];
  const { weeks, gap } = weeksTo(day, today);
  if (weeks.length === 0) return null;
  return (
    <table className="w-full table-fixed text-center">
      <caption className="sr-only">The week of the session</caption>
      <Weekdays />
      <tbody>
        {weeks.map((week, row) => (
          <tr key={week[0]} className={gap && row ? "border-t-2 border-dotted border-current/25" : undefined}>
            {week.map((each, column) => (
              <td
                key={each}
                aria-current={each === today ? "date" : undefined}
                className="h-16 pt-1 align-top text-sm"
              >
                <span
                  className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full px-1 whitespace-nowrap ${
                    each === day || each === today ? "font-semibold" : ""
                  } ${
                    each === today
                      ? "bg-green-800/15 text-green-900 dark:bg-green-300/20 dark:text-green-200"
                      : ""
                  }`}
                >
                  {/* The first day after a gap and the first of a month also say which month it is. */}
                  {each.endsWith("-01") || (gap && row === 1 && column === 0)
                    ? short.format(noon(each))
                    : Number(each.slice(8))}
                </span>
                {each === day ? (
                  <SmallCourt {...session} className="mx-auto w-9" />
                ) : (
                  each === today && (
                    <span className="block text-xs leading-5 font-medium whitespace-nowrap">Today</span>
                  )
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
