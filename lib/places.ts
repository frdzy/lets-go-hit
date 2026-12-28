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

/** The first to say yes get the places, so `players` must have them in that order. */
export function arrange<T extends { status: Status }>(format: Format, players: T[]) {
  const confirmed = players.filter(({ status }) => status === "confirmed");
  const size = format === "singles" ? 2 : 4;
  return { playing: confirmed.slice(0, size), waiting: confirmed.slice(size) };
}

export type Place = {
  kind: "player" | "you" | "invited" | "open";
  text: string;
  /** Needed only when they play doubles. */
  ifDoubles: boolean;
};

/** One place for each player on the court. "Either" becomes doubles when a third player confirms. */
export function places(format: Format, players: Player[]): { format: Format; places: Place[] } {
  const { playing } = arrange(format, players);
  const now = format === "either" && playing.length > 2 ? "doubles" : format;
  const size = now === "singles" ? 2 : 4;
  const invited = players.filter(({ status }) => status === "invited");

  const you: Omit<Place, "ifDoubles">[] =
    playing.length < size && invited.some(({ me }) => me) ? [{ kind: "you", text: "Maybe you?" }] : [];
  const others: Omit<Place, "ifDoubles">[] = invited
    .filter(({ me }) => !me)
    .slice(0, size - playing.length - you.length)
    .map(({ name }) => ({ kind: "invited", text: `${nameOr(name)}?` }));
  const open: Omit<Place, "ifDoubles">[] = Array.from(
    { length: size - playing.length - you.length - others.length },
    () => ({ kind: "open", text: "TBD" }),
  );
  const taken = playing.map(({ name }) => ({ kind: "player" as const, text: nameOr(name) }));
  // With "either", the person who looks must be in the two places that count for singles too.
  const all =
    now === "either" ? [...taken, ...you, ...others, ...open] : [...taken, ...others, ...open, ...you];
  return {
    format: now,
    places: all.map((place, index) => {
      const ifDoubles = now === "either" && index >= 2;
      return {
        ...place,
        ifDoubles,
        text: ifDoubles && place.kind === "open" ? "TBD if doubles" : place.text,
      };
    }),
  };
}

/** The same in one line, such as "Doubles: Fred, Alice, TBD, maybe you?". */
export function placesText(format: Format, players: Player[]) {
  const court = places(format, players);
  const names = court.places
    .filter(({ kind, ifDoubles }) => kind !== "open" || !ifDoubles)
    .map(({ kind, text }) => (kind === "you" ? "maybe you?" : text));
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

/** The answers that still make sense for this person, with the words for their button. */
export function answersFor(format: Format, players: Player[]): { answer: Answer; label: string }[] {
  const me = players.find((player) => player.me);
  if (!me) return [];
  const yes = { answer: "confirmed", label: "I’m in" } as const;
  const no = { answer: "declined", label: "Can’t make it" } as const;
  if (me.status === "confirmed") return [no];
  const isFull = arrange(format, withAnswer(players, "confirmed")).waiting.some((player) => player.me);
  const first = isFull ? { ...yes, label: "Join the waitlist" } : yes;
  return me.status === "declined" ? [first] : [first, no];
}

/** What a list says about a player, such as "Gus (invited)". */
export function statusText<T extends Player>(format: Format, players: T[], player: T) {
  const place = arrange(format, players).waiting.indexOf(player);
  const text =
    place >= 0
      ? `number ${place + 1} on the waitlist`
      : { confirmed: "confirmed", invited: "invited", declined: "can’t make it" }[player.status];
  return needsYes(player) ? `${text}, waits for a yes` : text;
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
