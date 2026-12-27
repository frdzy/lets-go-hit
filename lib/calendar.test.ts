import { expect, test } from "vitest";
import { dayOf, isComing, threeWeeks } from "./calendar.ts";

test("three weeks begin on Sunday, also over New Year", () => {
  const weeks = threeWeeks("2026-12-30");
  expect(weeks.map((week) => week.length)).toEqual([7, 7, 7]);
  expect(weeks[0]).toEqual([
    "2026-12-27",
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
  ]);
  expect(weeks[2]!.at(-1)).toBe("2027-01-16");
  expect(threeWeeks("2026-12-27")).toEqual(weeks);
  expect(threeWeeks("2027-01-02")).toEqual(weeks);
});

test("a clock change neither repeats nor skips a day", () => {
  // In the US, clocks change on March 14 and November 7, 2027.
  for (const today of ["2027-03-10", "2027-11-03"]) {
    const days = threeWeeks(today).flat();
    expect(new Set(days).size).toBe(21);
    expect(days).toContain(today);
  }
});

test("a time belongs to the day of the person's own clock", () => {
  expect(dayOf(new Date(2027, 0, 3, 0, 0))).toBe("2027-01-03");
  expect(dayOf(new Date(2027, 0, 3, 23, 59))).toBe("2027-01-03");
});

test("the list keeps a session for one more day", () => {
  const begin = new Date("2027-01-01T10:00:00Z");
  expect(isComing(begin, new Date("2027-01-02T09:59:00Z"))).toBe(true);
  expect(isComing(begin, new Date("2027-01-02T10:01:00Z"))).toBe(false);
});
