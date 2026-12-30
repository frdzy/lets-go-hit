import { expect, test } from "vitest";
import { codeEmail, inviteEmail, movedUpEmail, waitsEmail, type InviteDetails } from "./email.ts";

const details: InviteDetails = {
  createdBy: "Fred",
  beginTimestamp: new Date("2026-12-29T23:00:00Z"),
  format: "doubles",
  court: { kind: "booked", name: "Riverside Club" },
  players: [
    { name: "Fred", status: "confirmed", me: false },
    { name: "Alice", status: "confirmed", me: false },
    { name: "Lee", status: "invited", me: true },
  ],
};
const link = "https://example.com/invites#secret";

test("a sign-in code says which app it is for", () => {
  expect(codeEmail("123456", 5).text).toContain("Your code for Got a Court is 123456.");
});

test("an invite says who asks, when, where, who plays, and how to answer", () => {
  expect(inviteEmail(details, "America/New_York", link)).toEqual({
    subject: "Fred invited you to play doubles",
    text: `Hi Lee,

Fred invited you to play doubles.

Tue, Dec 29, 6:00 PM EST
Riverside Club
Doubles: Fred, Alice, TBD, maybe you?

Say if you can play:
${link}

If you don't know Fred, ignore this email.`,
  });
});

test("singles or doubles is tennis, and a missing court leaves no line", () => {
  const { subject, text } = inviteEmail(
    { ...details, format: "either", court: { kind: "needed" } },
    "UTC",
    link,
  );
  expect(subject).toBe("Fred invited you to play tennis");
  expect(text).toContain("Tue, Dec 29, 11:00 PM UTC\nSingles or doubles: Fred, Alice, maybe you?\n\n");
});

test("a walk-on says so, because the court may be taken", () => {
  const court = { kind: "walkOn", name: "City Park" } as const;
  expect(inviteEmail({ ...details, court }, "UTC", link).text).toContain("\nWalk-on at City Park\n");
});

test("nothing that a person typed can put another link in the email", () => {
  const { subject, text } = inviteEmail(
    {
      ...details,
      createdBy: "Win at spam.example",
      court: { kind: "walkOn", name: "https://spam.example" },
      players: details.players.map((player) => ({ ...player, name: "www.spam.example" })),
    },
    "UTC",
    link,
  );
  expect(subject + text).not.toContain("spam");
  expect(subject).toBe("A player invited you to play doubles");
});

test("someone who moved up learns that they play, and how to say no", () => {
  const players = details.players.map((player) => ({ ...player, status: "confirmed" as const }));
  expect(movedUpEmail({ ...details, players }, "America/New_York", link)).toEqual({
    subject: "You're playing: Tue, Dec 29, 6:00 PM EST",
    text: `Hi Lee,

A place opened up in Fred's game, so you're off the waitlist and playing.

Tue, Dec 29, 6:00 PM EST
Riverside Club
Doubles: Fred, Alice, Lee, TBD

If you can't make it any more, say so here:
${link}`,
  });
});

test("the maker of a team session learns who waits, without a link from a name", () => {
  const waits = { name: "Gus", team: "Aces", beginTimestamp: details.beginTimestamp };
  expect(waitsEmail(waits, "America/New_York", "https://example.com/schedules/1")).toEqual({
    subject: "Gus joined your session as a guest",
    text: `Gus said yes to your session for Aces on Tue, Dec 29, 6:00 PM EST, but is not on the team.

They have a place in line, but can’t see who plays.

Show them the names, or remove them:
https://example.com/schedules/1`,
  });
  const spam = { ...waits, name: "spam.example", team: "www.spam.example" };
  const { subject, text } = waitsEmail(spam, "UTC", link);
  expect(subject + text).not.toContain("spam");
});
