import { gameName, placesText, type Format, type Player } from "./places.ts";
import { plainOr } from "./plain-name.ts";

export type EmailSettings = { url: string; key: string | undefined; from: string; local: boolean };

/** Sends with Resend. Without a key, a local app prints the email in place of sending it. */
export async function sendEmail(
  { url, key, from, local }: EmailSettings,
  { to, subject, text }: { to: string; subject: string; text: string },
) {
  if (!key) {
    if (!local) throw new Error("RESEND_API_KEY is missing, so no email can be sent.");
    console.log(`Email to ${to}: ${subject}\n\n${text}`);
    return;
  }
  const response = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text }),
  });
  if (!response.ok) throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
}

export const codeEmail = (code: string, minutes: number) => ({
  subject: `${code} is your sign-in code`,
  text: `Your code for Let's Go Play Tennis is ${code}.\n\nIt works for ${minutes} minutes. If you did not ask for it, ignore this email.`,
});

export type InviteDetails = {
  createdBy: string;
  beginTimestamp: Date;
  format: Format;
  reservation: { court: string } | null;
  players: Player[];
};

/** "Tue, Dec 29, 6:00 PM EST": the server cannot know the reader's time zone, so it names the sender's. */
function timeIn(timeZone: string, at: Date) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(at);
}

/** Names and courts are what people typed, so each one goes in only without a web address. */
export function inviteEmail(details: InviteDetails, timeZone: string, link: string) {
  const from = plainOr(details.createdBy, "A player");
  const players = details.players.map((player) => ({ ...player, name: plainOr(player.name, "A player") }));
  const court = plainOr(details.reservation?.court, null);
  const me = players.find((player) => player.me);
  const subject = `${from} invited you to play ${gameName(details.format)}`;
  return {
    subject,
    text: [
      `Hi ${me?.name || "there"},`,
      `${subject}.`,
      [timeIn(timeZone, details.beginTimestamp), court, placesText(details.format, players)]
        .filter(Boolean)
        .join("\n"),
      `Say if you can play:\n${link}`,
      `If you don't know ${from}, ignore this email.`,
    ].join("\n\n"),
  };
}
