import { formatName, type CourtKind, type Format } from "./places.ts";

export type Shared = { format: Format; court: { kind: CourtKind; name?: string } };

/** The message that goes to the group with the link. `time` is in the sender's own time zone. */
export const shareText = (time: string, shared: Shared, link: string) =>
  `Tennis on ${what(time, shared)}. Join here:\n${link}`;

/** The message with one link for several sessions. */
export const shareSeveralText = (sessions: ({ time: string } & Shared)[], link: string) =>
  ["Tennis, pick a time:", ...sessions.map(({ time, ...shared }) => what(time, shared)), link].join("\n");

function what(time: string, { format, court }: Shared) {
  const place = court.kind === "walkOn" ? `walk-on at ${court.name}` : court.name;
  return [time, place, formatName[format].toLowerCase()].filter(Boolean).join(", ");
}
