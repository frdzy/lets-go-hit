import { formatName, type CourtKind, type Format } from "./places.ts";

export type Shared = { format: Format; court: { kind: CourtKind; name?: string } };

/** The message that goes to the group with the link. `time` is in the sender's own time zone. */
export function shareText(time: string, { format, court }: Shared, link: string) {
  const place = court.kind === "walkOn" ? `walk-on at ${court.name}` : court.name;
  const what = [time, place, formatName[format].toLowerCase()].filter(Boolean).join(", ");
  return `Tennis on ${what}. Join here:\n${link}`;
}
