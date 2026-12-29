import { useHydrated } from "@tanstack/react-router";
import { awayFrom, dayOf } from "../../lib/calendar.ts";

const format = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** Times in the person's own time zone. The server does not know it, so it leaves them out. */
export function Time({ at, until }: { at: Date; until?: Date | null }) {
  const hydrated = useHydrated();
  return (
    <time dateTime={at.toISOString()}>
      {hydrated ? (until ? format.formatRange(at, until) : format.format(at)) : "\u00a0"}
    </time>
  );
}

const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

/** Two hours of one day share their "PM". On another day, a range would add both dates. */
const clocks = (at: Date, until: Date) =>
  dayOf(at) === dayOf(until) ? clock.formatRange(at, until) : `${clock.format(at)} – ${clock.format(until)}`;

/** Only the hour, for a time on a day that the page shows already. */
export function Clock({ at, until }: { at: Date; until?: Date | null }) {
  const hydrated = useHydrated();
  return (
    <time dateTime={at.toISOString()}>
      {hydrated ? (until ? clocks(at, until) : clock.format(at)) : "\u00a0"}
    </time>
  );
}

/** Leaves out the date on the day that the page shows already. */
export function DayAndClock({ at, until, sameDayAs }: { at: Date; until: Date; sameDayAs: Date }) {
  const hydrated = useHydrated();
  if (hydrated && dayOf(at) === dayOf(sameDayAs)) return <Clock at={at} until={until} />;
  return <Time at={at} until={until} />;
}

const day = { weekday: "long", month: "short", day: "numeric" } as const;
const longDay = new Intl.DateTimeFormat(undefined, day);
const longDayAndYear = new Intl.DateTimeFormat(undefined, { ...day, year: "numeric" });
const away = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

/** Such as "Wednesday, Dec 30". A day that is months away also has its year. */
export function LongDay({ at, now }: { at: Date; now: Date }) {
  if (!useHydrated()) return "\u00a0";
  const { unit } = awayFrom(dayOf(at), dayOf(now));
  return (unit === "month" || unit === "year" ? longDayAndYear : longDay).format(at);
}

/** Such as "In 2 days". */
export function Distance({ at, now }: { at: Date; now: Date }) {
  if (!useHydrated()) return "\u00a0";
  const { value, unit } = awayFrom(dayOf(at), dayOf(now));
  const text = away.format(value, unit);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Tells the server the person's time zone, for the time in an email. */
export function TimeZoneField() {
  const hydrated = useHydrated();
  return (
    <input
      type="hidden"
      name="timeZone"
      value={hydrated ? Intl.DateTimeFormat().resolvedOptions().timeZone : ""}
    />
  );
}

/** For option texts, which can hold only text. */
export const useTimeText = () => {
  const hydrated = useHydrated();
  return (at: Date) => (hydrated ? format.format(at) : "");
};

/** The value that a datetime-local field needs: the person's own time, to the minute. */
export function toFieldValue(at: Date) {
  const local = new Date(at.getTime() - at.getTimezoneOffset() * 60 * 1000);
  return local.toISOString().slice(0, 16);
}
