import { expect, test } from "vitest";
import {
  answersFor,
  arrange,
  markOf,
  needsYes,
  places,
  myState,
  groups,
  placesText,
  placesToFill,
  roomText,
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
const texts = (...input: Parameters<typeof places>) =>
  places(...input).places.map(({ kind, player }) => player?.name ?? kind);

test("singles", () => {
  expect(texts("singles", [fred, you])).toEqual(["Fred", "Lee"]);
  expect(placesText("singles", [fred, you])).toBe("Singles: Fred, maybe you?");
  expect(texts("singles", [fred])).toEqual(["Fred", "open"]);
});

test("doubles", () => {
  expect(texts("doubles", [fred, alice, you])).toEqual(["Fred", "Alice", "open", "Lee"]);
  expect(placesText("doubles", [fred, alice, you])).toBe("Doubles: Fred, Alice, TBD, maybe you?");
  expect(texts("doubles", [fred, player("Olive", "invited"), you])).toEqual(["Fred", "Olive", "open", "Lee"]);
});

test("either keeps the person who looks in the first two places", () => {
  const olive = player("Olive", "invited");
  expect(places("either", [fred, olive, you]).places).toEqual([
    { kind: "player", player: fred, ifDoubles: false },
    { kind: "you", player: you, ifDoubles: false },
    { kind: "invited", player: olive, ifDoubles: true },
    { kind: "open", player: null, ifDoubles: true },
  ]);
  expect(texts("either", [fred, olive, you])).toEqual(["Fred", "Lee", "Olive", "open"]);
  expect(texts("either", [fred, { ...you, status: "confirmed" }]).slice(0, 2)).toEqual(["Fred", "Lee"]);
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
  expect(texts("singles", [fred, player("Olive", "declined")])).toEqual(["Fred", "open"]);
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

test("the page says what this person's own answer comes to", () => {
  const as = (status: Status) => ({ ...you, status });
  expect(myState("singles", [fred])).toBeNull();
  expect(myState("singles", [fred, you])).toEqual({ title: "Are you in?" });
  expect(myState("singles", [fred, as("confirmed")])).toEqual({ title: "You’re in" });
  expect(myState("singles", [fred, as("declined")])).toEqual({ title: "You can’t make it" });
  expect(myState("singles", [fred, alice, you])).toEqual({
    title: "The places are taken",
    detail: "You’d be first on the waitlist.",
  });
  expect(myState("singles", [fred, alice, gus, you])?.detail).toBe("You’d be number 2 on the waitlist.");
  expect(myState("singles", [fred, alice, as("confirmed")])).toEqual({ title: "First on the waitlist" });
  expect(myState("singles", [fred, alice, gus, as("confirmed")])).toEqual({
    title: "Number 2 on the waitlist",
  });
});

test("the page says how many can still play, and what the maker still has to fill", () => {
  const zoe = player("Zoe", "invited");
  expect(roomText("doubles", [fred, zoe])).toBe("3 places open");
  expect(roomText("singles", [fred])).toBe("1 place open");
  expect(roomText("singles", [fred, alice, gus])).toBe("Full");
  // "Either" can begin with two.
  expect(roomText("either", [fred])).toBe("1 place open");
  expect(roomText("either", [fred, alice])).toBe("2 more for doubles");
  expect(roomText("either", [fred, alice, gus])).toBe("1 place open");

  expect(placesToFill("doubles", [fred, zoe])).toEqual({ title: "2 places open", wanted: true });
  expect(placesToFill("singles", [fred, zoe])).toEqual({ title: "Waiting for answers", wanted: false });
  expect(placesToFill("singles", [fred, alice])).toEqual({ title: "Everyone’s in", wanted: false });
  expect(placesToFill("either", [fred, alice])).toEqual({ title: "2 more for doubles", wanted: false });
});

test("the others are in one line for each answer", () => {
  const zoe = player("Zoe", "invited");
  const max = player("Max", "declined");
  expect(groups("singles", [fred, alice, gus, zoe, you, max])).toEqual({
    playing: [fred, alice],
    waiting: [gus],
    invited: [zoe],
    declined: [max],
  });
  const waiting = player("Lee", "confirmed", true);
  expect(groups("singles", [fred, alice, waiting]).waiting, "with their own place in line").toEqual([
    waiting,
  ]);
});
