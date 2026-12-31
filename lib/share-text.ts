import { formatName, type CourtKind, type Format } from "./places.ts";

export type Shared = { format: Format; court: { kind: CourtKind; name?: string } };

/**
 * The message that goes to the group with the link. `time` is in the sender's own time zone, and `chat`
 * opens WhatsApp with the answer typed.
 */
export function shareText(time: string, { format, court }: Shared, link: string, chat: string | null = null) {
  const place = court.kind === "walkOn" ? `walk-on at ${court.name}` : court.name;
  const what = [time, place, formatName[format].toLowerCase()].filter(Boolean).join(", ");
  return chat
    ? `Tennis on ${what}. Join on WhatsApp:\n${chat}\n\nOr with your email:\n${link}`
    : `Tennis on ${what}. Join here:\n${link}`;
}
