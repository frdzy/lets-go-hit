/**
 * Days as "2027-01-03", without a time, so an hour that a clock change adds or skips cannot move them.
 * `dayOf` reads the time zone of the machine, so call it only in the browser.
 */
const pad = (value: number) => String(value).padStart(2, "0");

export const dayOf = (at: Date) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

const dayLength = 24 * 60 * 60 * 1000;

const startOf = (day: string) => new Date(`${day}T00:00:00Z`).getTime();

/** Seven days from a Sunday: the week of this day, or one that many weeks later. */
function weekOf(day: string, later = 0): string[] {
  const at = startOf(day);
  const sunday = at - new Date(at).getUTCDay() * dayLength;
  return [0, 1, 2, 3, 4, 5, 6].map((each) =>
    new Date(sunday + (later * 7 + each) * dayLength).toISOString().slice(0, 10),
  );
}

/** Three weeks of seven days, from the Sunday on or before today. */
export const threeWeeks = (today: string) => [0, 1, 2].map((later) => weekOf(today, later));

/**
 * The weeks that show how far away a day is: this one, and its own when that is another. None for a
 * day in an earlier week. `gap` is true when there are weeks between the two.
 */
export function weeksTo(day: string, today: string): { weeks: string[][]; gap: boolean } {
  const [now, then] = [weekOf(today), weekOf(day)];
  const apart = Math.round((startOf(then[0]!) - startOf(now[0]!)) / (7 * dayLength));
  if (apart < 0) return { weeks: [], gap: false };
  return { weeks: apart ? [now, then] : [now], gap: apart > 1 };
}

/** How far a day is from today, in the unit that people would use. Less than 0 is in the past. */
export function awayFrom(
  day: string,
  today: string,
): { value: number; unit: "day" | "week" | "month" | "year" } {
  const days = Math.round((startOf(day) - startOf(today)) / dayLength);
  const far = Math.abs(days);
  if (far < 14) return { value: days, unit: "day" };
  if (far < 60) return { value: Math.round(days / 7), unit: "week" };
  if (far < 350) return { value: Math.round(days / 30.4), unit: "month" };
  return { value: Math.round(days / 365), unit: "year" };
}

/** The list keeps a session for one more day, so it does not vanish while people play. */
export const isComing = (begin: Date, now: Date) => begin.getTime() > now.getTime() - dayLength;
