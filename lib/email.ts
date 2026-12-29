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
  text: `Your code for Got a Court is ${code}.\n\nIt works for ${minutes} minutes. If you did not ask for it, ignore this email.`,
});

export type InviteDetails = {
  createdBy: string;
  beginTimestamp: Date;
  format: Format;
  court: { kind: "needed" } | { kind: "booked" | "walkOn"; name: string };
  players: Player[];
};

/** "Tue, Dec 29, 6:00 PM EST": the server cannot know the reader's time zone, so it names the sender's. */
export function timeIn(timeZone: string, at: Date) {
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
function parts(details: InviteDetails, timeZone: string) {
  const players = details.players.map((player) => ({ ...player, name: plainOr(player.name, "A player") }));
  const time = timeIn(timeZone, details.beginTimestamp);
  const name = details.court.kind === "needed" ? null : plainOr(details.court.name, null);
  const court = name && details.court.kind === "walkOn" ? `Walk-on at ${name}` : name;
  return {
    from: plainOr(details.createdBy, "A player"),
    hello: `Hi ${players.find((player) => player.me)?.name || "there"},`,
    time,
    summary: [time, court, placesText(details.format, players)].filter(Boolean).join("\n"),
  };
}

/** Time, court and players, one line for each. */
export const summaryOf = (details: InviteDetails, timeZone: string) => parts(details, timeZone).summary;

export function inviteEmail(details: InviteDetails, timeZone: string, link: string) {
  const { from, hello, summary } = parts(details, timeZone);
  const subject = `${from} invited you to play ${gameName(details.format)}`;
  return {
    subject,
    text: [
      hello,
      `${subject}.`,
      summary,
      `Say if you can play:\n${link}`,
      `If you don't know ${from}, ignore this email.`,
    ].join("\n\n"),
  };
}

/** For someone who said yes when it was full. */
export function movedUpEmail(details: InviteDetails, timeZone: string, link: string) {
  const { from, hello, time, summary } = parts(details, timeZone);
  return {
    subject: `You're playing: ${time}`,
    text: [
      hello,
      `A place opened up in ${from}'s game, so you're off the waitlist and playing.`,
      summary,
      `If you can't make it any more, say so here:\n${link}`,
    ].join("\n\n"),
  };
}

/** For the maker of a team session, about the first person who waits for a yes. */
export function waitsEmail(
  { name, team, beginTimestamp }: { name: string; team: string; beginTimestamp: Date },
  timeZone: string,
  link: string,
) {
  const who = plainOr(name, "A player");
  return {
    subject: `${who} joined your session as a guest`,
    text: [
      `${who} said yes to your session for ${plainOr(team, "your team")} on ${timeIn(timeZone, beginTimestamp)}, but is not on the team.`,
      "They have a place in line, but can’t see who plays.",
      `Show them the names, or remove them:\n${link}`,
    ].join("\n\n"),
  };
}
