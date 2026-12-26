import { useHydrated } from "@tanstack/react-router";

const format = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** Times in the person's own time zone. The server does not know it, so it leaves them out. */
export function Time({ at, until }: { at: Date; until?: Date }) {
  const hydrated = useHydrated();
  return (
    <time dateTime={at.toISOString()}>
      {hydrated ? (until ? format.formatRange(at, until) : format.format(at)) : "\u00a0"}
    </time>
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
