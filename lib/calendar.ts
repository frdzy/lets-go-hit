/**
 * Days as "2027-01-03", without a time, so an hour that a clock change adds or skips cannot move them.
 * `dayOf` reads the time zone of the machine, so call it only in the browser.
 */
const pad = (value: number) => String(value).padStart(2, "0");

export const dayOf = (at: Date) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

const dayLength = 24 * 60 * 60 * 1000;

/** Three weeks of seven days, from the Sunday on or before today. */
export function threeWeeks(today: string): string[][] {
  const at = new Date(`${today}T00:00:00Z`);
  const sunday = at.getTime() - at.getUTCDay() * dayLength;
  return [0, 1, 2].map((week) =>
    [0, 1, 2, 3, 4, 5, 6].map((day) =>
      new Date(sunday + (week * 7 + day) * dayLength).toISOString().slice(0, 10),
    ),
  );
}

/** The list keeps a session for one more day, so it does not vanish while people play. */
export const isComing = (begin: Date, now: Date) => begin.getTime() > now.getTime() - dayLength;
