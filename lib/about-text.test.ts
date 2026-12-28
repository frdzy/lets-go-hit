import { expect, test } from "vitest";
import { aboutText } from "./about-text.ts";

const olive = { name: "Olive", me: false, organizer: true };
const base = { team: "Aces", mine: false, organizer: "Olive", bookedBy: olive, namesHidden: false };

test("the last line says who organizes and who booked", () => {
  expect(aboutText(base)).toBe("For Aces. Olive organizes and booked the court.");
  expect(aboutText({ ...base, team: null, bookedBy: null })).toBe("Olive organizes.");
  expect(aboutText({ ...base, bookedBy: { name: "Ana", me: false, organizer: false } })).toBe(
    "For Aces. Olive organizes. Ana booked the court.",
  );
  expect(aboutText({ ...base, bookedBy: { name: "Fred", me: true, organizer: false } })).toBe(
    "For Aces. Olive organizes. You booked the court.",
  );
});

test("the organizer reads only what is new to them", () => {
  const mine = { ...base, mine: true, bookedBy: { ...olive, me: true } };
  expect(aboutText(mine)).toBe("For Aces. You booked the court.");
  expect(aboutText({ ...mine, team: null, bookedBy: null })).toBe("");
});

test("someone who sees no names gets only the team", () => {
  expect(aboutText({ ...base, namesHidden: true, bookedBy: null })).toBe("For Aces.");
});
