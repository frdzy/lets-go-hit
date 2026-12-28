import { expect, test } from "vitest";
import {
  answersFor,
  arrange,
  markOf,
  needsYes,
  places,
  placesText,
  statusText,
  withAnswer,
  type Player,
  type Status,
} from "./places.ts";

const player = (name: string, status: Status = "confirmed", me = false): Player => ({ name, status, me });
const fred = player("Fred");
const alice = player("Alice");
const gus = player("Gus");
const sam = player("Sam");
const you = player("Lee", "invited", true);
const texts = (...input: Parameters<typeof places>) => places(...input).places.map(({ text }) => text);

test("singles", () => {
  expect(texts("singles", [fred, you])).toEqual(["Fred", "Maybe you?"]);
  expect(placesText("singles", [fred, you])).toBe("Singles: Fred, maybe you?");
  expect(texts("singles", [fred])).toEqual(["Fred", "TBD"]);
});

test("doubles", () => {
  expect(texts("doubles", [fred, alice, you])).toEqual(["Fred", "Alice", "TBD", "Maybe you?"]);
  expect(placesText("doubles", [fred, alice, you])).toBe("Doubles: Fred, Alice, TBD, maybe you?");
  expect(texts("doubles", [fred, player("Olive", "invited"), you])).toEqual([
    "Fred",
    "Olive?",
    "TBD",
    "Maybe you?",
  ]);
});

test("either keeps the person who looks in the first two places", () => {
  const players = [fred, player("Olive", "invited"), you];
  expect(places("either", players).places).toEqual([
    { kind: "player", text: "Fred", ifDoubles: false },
    { kind: "you", text: "Maybe you?", ifDoubles: false },
    { kind: "invited", text: "Olive?", ifDoubles: true },
    { kind: "open", text: "TBD if doubles", ifDoubles: true },
  ]);
  expect(placesText("either", [fred, you])).toBe("Singles or doubles: Fred, maybe you?");
});

test("either becomes doubles when a third player confirms", () => {
  expect(places("either", [fred, alice]).format).toBe("either");
  expect(places("either", [fred, alice, gus, you])).toMatchObject({ format: "doubles" });
  expect(placesText("either", [fred, alice, gus, you])).toBe("Doubles: Fred, Alice, Gus, maybe you?");
});

test("the first to say yes get the places, and the next one waits", () => {
  expect(arrange("singles", [fred, alice, gus])).toEqual({ playing: [fred, alice], waiting: [gus] });
  expect(arrange("either", [fred, alice, gus, sam, player("Lee")]).waiting).toEqual([player("Lee")]);
  // Someone who is only invited does not hold a place.
  expect(arrange("singles", [fred, you, alice]).playing).toEqual([fred, alice]);
  expect(texts("singles", [fred, alice, you])).toEqual(["Fred", "Alice"]);
});

test("an answer goes to the end, so it takes nobody's place", () => {
  const players = [{ ...you }, fred, alice];
  expect(arrange("singles", withAnswer(players, "confirmed")).waiting).toEqual([
    { ...you, status: "confirmed" },
  ]);
  const confirmed = [fred, { ...you, status: "confirmed" as const }, alice];
  expect(withAnswer(confirmed, "confirmed")).toBe(confirmed);
  expect(arrange("singles", withAnswer(confirmed, "declined")).playing).toEqual([fred, alice]);
});

test("an answer puts the person after those who are in, and before the others", () => {
  const olive = player("Olive");
  const zoe = player("Zoe", "invited");
  const names = (players: Player[]) => players.map(({ name }) => name);
  const inPlace = [olive, player("Fred", "confirmed", true), zoe];
  expect(names(withAnswer(inPlace, "declined"))).toEqual(["Olive", "Fred", "Zoe"]);
  expect(names(withAnswer([olive, you, zoe], "confirmed"))).toEqual(["Olive", "Lee", "Zoe"]);
});

test("someone who cannot make it has no place", () => {
  expect(texts("singles", [fred, player("Olive", "declined")])).toEqual(["Fred", "TBD"]);
});

test("the buttons fit the answer so far, and offer the waitlist when it is full", () => {
  const labels = (...input: Parameters<typeof answersFor>) => answersFor(...input).map(({ label }) => label);
  expect(labels("singles", [fred, you])).toEqual(["I’m in", "Can’t make it"]);
  expect(labels("singles", [fred, alice, you])).toEqual(["Join the waitlist", "Can’t make it"]);
  expect(labels("either", [fred, alice, you])).toEqual(["I’m in", "Can’t make it"]);
  expect(labels("singles", [fred, { ...you, status: "confirmed" }])).toEqual(["Can’t make it"]);
  expect(labels("singles", [fred, { ...you, status: "declined" }])).toEqual(["I’m in"]);
  expect(labels("singles", [fred])).toEqual([]);
});

test("a list says who waits, and in which order", () => {
  const players = [fred, alice, gus, sam, you];
  expect(players.map((each) => statusText("singles", players, each))).toEqual([
    "confirmed",
    "confirmed",
    "number 1 on the waitlist",
    "number 2 on the waitlist",
    "invited",
  ]);
});

test("a guest needs a yes as long as they are in, and their status does not say so", () => {
  const waiting = { ...gus, waits: true };
  const players = [fred, waiting, { ...sam, waits: true }];
  expect(players.map(needsYes)).toEqual([false, true, true]);
  expect(statusText("doubles", players, waiting)).toBe("confirmed");
  expect(statusText("singles", players, players[2]!)).toBe("number 1 on the waitlist");
  const out = { ...waiting, status: "declined" as const };
  expect(needsYes(out)).toBe(false);
  expect(statusText("singles", [fred, out], out)).toBe("can’t make it");
});

test("the small court says who plays, who waits and what the court is", () => {
  const yes = (...names: string[]) =>
    names.map((name) => ({ name, me: false, status: "confirmed" as const }));
  const asked = { name: "Gus", me: true, status: "invited" as const };
  expect(markOf("needed", "singles", [...yes("Fred"), asked])).toMatchObject({
    size: 2,
    playing: 1,
    waiting: 0,
    text: "Needs a court, 1 of 2 players",
  });
  // "Either" is singles until a third player confirms.
  expect(markOf("walkOn", "either", yes("Fred", "Ana")).text).toBe("Walk-on, 2 of 2 players");
  expect(markOf("walkOn", "either", yes("Fred", "Ana", "Bo")).text).toBe("Walk-on, 3 of 4 players");
  expect(markOf("booked", "doubles", yes("Fred", "Ana", "Bo", "Kim", "Lee", "Max")).text).toBe(
    "Court booked, 4 of 4 players, 2 waiting",
  );
});
