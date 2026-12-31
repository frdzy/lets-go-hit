/** Who has a place in a session and who waits. The page, the email and the tests share this. */

export const formats = ["singles", "doubles", "either"] as const;
export type Format = (typeof formats)[number];
export const formatName: Record<Format, string> = {
  singles: "Singles",
  doubles: "Doubles",
  either: "Singles or doubles",
};

export type Status = "confirmed" | "declined" | "invited";
export type Player = {
  name: string;
  me: boolean;
  status: Status;
  /** Joined with the link of a team, and needs a yes from the maker of the session or the captain. */
  waits?: boolean;
};

/** Someone who is in, but not known to the team yet. They hold their place meanwhile. */
export const needsYes = ({ status, waits }: Player) => !!waits && status === "confirmed";

const nameOr = (name: string) => name || "Unnamed";

/** How many can play at most. */
const mostOf = (format: Format) => (format === "singles" ? 2 : 4);

/** True when one more yes gets a place. */
export const hasRoom = (format: Format, players: { status: Status }[]) =>
  players.filter(({ status }) => status === "confirmed").length < mostOf(format);

/** The first to say yes get the places, so `players` must have them in that order. */
export function arrange<T extends { status: Status }>(format: Format, players: T[]) {
  const confirmed = players.filter(({ status }) => status === "confirmed");
  const size = mostOf(format);
  return { playing: confirmed.slice(0, size), waiting: confirmed.slice(size) };
}

export type Place<T extends Player = Player> = {
  kind: "player" | "you" | "invited" | "open";
  /** Null for an open place. */
  player: T | null;
  /** Needed only when they play doubles. */
  ifDoubles: boolean;
};

/** One place for each player on the court. "Either" becomes doubles when a third player confirms. */
export function places<T extends Player>(
  format: Format,
  players: T[],
): { format: Format; places: Place<T>[] } {
  const { playing } = arrange(format, players);
  const now = format === "either" && playing.length > 2 ? "doubles" : format;
  const size = now === "singles" ? 2 : 4;
  const invited = players.filter(({ status }) => status === "invited");

  type Taken = Omit<Place<T>, "ifDoubles">;
  const you: Taken[] = invited
    .filter(({ me }) => me)
    .slice(0, playing.length < size ? 1 : 0)
    .map((player) => ({ kind: "you", player }));
  const others: Taken[] = invited
    .filter(({ me }) => !me)
    .slice(0, size - playing.length - you.length)
    .map((player) => ({ kind: "invited", player }));
  const open: Taken[] = Array.from({ length: size - playing.length - you.length - others.length }, () => ({
    kind: "open",
    player: null,
  }));
  const taken: Taken[] = playing.map((player) => ({ kind: "player", player }));
  // With "either", the person who looks must be in the two places that count for singles too.
  const all =
    now === "either" ? [...taken, ...you, ...others, ...open] : [...taken, ...others, ...open, ...you];
  return {
    format: now,
    places: all.map((place, index) => ({ ...place, ifDoubles: now === "either" && index >= 2 })),
  };
}

/** All places in one line for an email, such as "Doubles: Fred, Alice, TBD, maybe you?". */
export function placesText(format: Format, players: Player[]) {
  const court = places(format, players);
  const names = court.places
    .filter(({ kind, ifDoubles }) => kind !== "open" || !ifDoubles)
    .map(({ kind, player }) => {
      if (!player) return "TBD";
      if (kind === "you") return "maybe you?";
      return kind === "invited" ? `${nameOr(player.name)}?` : nameOr(player.name);
    });
  return `${formatName[court.format]}: ${names.join(", ")}`;
}

/**
 * The players as they are after this person's answer, before the server has it. In the order that the
 * server gives too (`readSchedules` in db/queries.ts), or a row would move again when its answer comes:
 * those who are in, then this person, then the others.
 */
export function withAnswer<T extends Player>(players: T[], answer: Answer): T[] {
  const me = players.find((player) => player.me);
  if (!me || me.status === answer) return players;
  const others = players.filter((player) => !player.me);
  return [
    ...others.filter(({ status }) => status === "confirmed"),
    { ...me, status: answer },
    ...others.filter(({ status }) => status !== "confirmed"),
  ];
}

/** As in "invited you to play doubles". */
export const gameName = (format: Format) => (format === "either" ? "tennis" : format);

export type Answer = "confirmed" | "declined";

/** True when this person would have to wait after a yes. `players` includes them. */
export const isFullFor = (format: Format, players: Player[]) =>
  arrange(format, withAnswer(players, "confirmed")).waiting.some((player) => player.me);

/** The answers that still make sense for this person, with the words for their button. */
export function answersFor(format: Format, players: Player[]): { answer: Answer; label: string }[] {
  const me = players.find((player) => player.me);
  if (!me) return [];
  const yes = { answer: "confirmed", label: "I’m in" } as const;
  const no = { answer: "declined", label: "Can’t make it" } as const;
  if (me.status === "confirmed") return [no];
  const first = isFullFor(format, players) ? { ...yes, label: "Join the waitlist" } : yes;
  return me.status === "declined" ? [first] : [first, no];
}

/** What a list says about a player, such as "Gus (invited)". */
export function statusText<T extends Player>(format: Format, players: T[], player: T) {
  const place = arrange(format, players).waiting.indexOf(player);
  if (place >= 0) return `number ${place + 1} on the waitlist`;
  return { confirmed: "confirmed", invited: "invited", declined: "can’t make it" }[player.status];
}

const inLine = (number: number) => (number === 1 ? "First" : `Number ${number}`);

/** What the page says to this person about their own answer. Null for someone who is not a player. */
export function myState(format: Format, players: Player[]): { title: string; detail?: string } | null {
  const me = players.find((player) => player.me);
  if (!me) return null;
  if (me.status === "declined") return { title: "You can’t make it" };
  const place =
    arrange(format, withAnswer(players, "confirmed")).waiting.findIndex((player) => player.me) + 1;
  if (me.status === "invited")
    return place
      ? { title: "The places are taken", detail: `You’d be ${inLine(place).toLowerCase()} on the waitlist.` }
      : { title: "Are you in?" };
  return { title: place ? `${inLine(place)} on the waitlist` : "You’re in" };
}

const count = (open: number) => `${open} ${open === 1 ? "place" : "places"} open`;

/** How many can still play. "Either" can begin with two, so the others are extra. */
export function roomText(format: Format, players: Player[]) {
  const { playing } = arrange(format, players);
  if (format === "either" && playing.length === 2) return "2 more for doubles";
  const size = format === "singles" || (format === "either" && playing.length < 2) ? 2 : 4;
  return playing.length < size ? count(size - playing.length) : "Full";
}

/** What the maker of a session still has to do for its places. */
export function placesToFill(format: Format, players: Player[]): { title: string; wanted: boolean } {
  const room = roomText(format, players);
  if (room === "Full") return { title: "Everyone’s in", wanted: false };
  if (format === "either" && arrange(format, players).playing.length === 2)
    return { title: room, wanted: false };
  const open = places(format, players).places.filter(({ kind, ifDoubles }) => kind === "open" && !ifDoubles);
  return open.length
    ? { title: count(open.length), wanted: true }
    : { title: "Waiting for answers", wanted: false };
}

/**
 * The players in the groups that a page lists. The person who looks reads their own answer elsewhere, so
 * "invited" and "declined" have only the others.
 */
export function groups<T extends Player>(format: Format, players: T[]) {
  const others = players.filter(({ me }) => !me);
  return {
    ...arrange(format, players),
    invited: others.filter(({ status }) => status === "invited"),
    declined: others.filter(({ status }) => status === "declined"),
  };
}

export type CourtKind = "needed" | "booked" | "walkOn";
const courtText: Record<CourtKind, string> = {
  needed: "Needs a court",
  booked: "Court booked",
  walkOn: "Walk-on",
};

/** What the small court of a session shows, and the same in words. */
export function markOf(court: CourtKind, format: Format, players: Player[]) {
  const { playing, waiting } = arrange(format, players);
  const size = places(format, players).format === "doubles" ? 4 : 2;
  const words = [courtText[court], `${playing.length} of ${size} players`];
  if (waiting.length) words.push(`${waiting.length} waiting`);
  return { court, size, playing: playing.length, waiting: waiting.length, text: words.join(", ") };
}
