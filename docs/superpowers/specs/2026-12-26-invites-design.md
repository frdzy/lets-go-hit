# Invite players to a session

Status: approved on 2026-12-26. Built before the calendar.

## Why

A session has only the person who made it as a player, because the app has no way to add another. The `invite` branch (pull request 15) began this for the RedwoodJS app in 2025. It sent an email, but the page that its link opens was never built. The calendar needs players to fill its courts.

This design does not use the design notes that are only on Fred's Mac (commit 57d7257), at Fred's choice.

## Goals

- Add someone who has already said yes, or invite someone who hasn't. The two are separate buttons.
- An invited person answers from the email with one press, without an account.
- Everyone sees if it is singles, doubles or not decided yet, and which places are open.
- Someone who has an account, or makes one later with that address, finds the session there.

## Not goals

- Sending invites to a phone. The button is there, but it only counts who wants it. Also no WhatsApp, reminders, or an email when a session changes or is deleted.
- Joining a session that you were not invited to.
- The strips and the small courts in a list. They come with the calendar.

## Approaches

How an invited person says yes:

| Approach | For | Against |
| --- | --- | --- |
| **The link is enough (proposed)** | One press. The email already proves that they can read that inbox. | Someone who gets the email forwarded can answer for them. |
| Sign in with a code first | Each yes belongs to an account | A second email and a code, for a yes to a game. Some will stop there. |
| No email, only typed names | Least to build | The person who makes the session does all the asking. |

The old branch is rebuilt and not rebased: main has none of the files that it changes. What stays from it: a player without an account, a typed name, and a link whose secret is stored only as a hash.

## What people see

**New session:** gets a choice of singles, doubles or either. Either is chosen at first.

**On your own session**, under the players, there are two buttons:

- **Add confirmed name:** asks for a name only. That player counts as confirmed, because you have asked them yourself.
- **Invite a friend:** asks for a name, then how to reach them: email or phone.
  - **Email:** asks for the address and sends the email. The player shows as invited.
  - **Phone:** shows "Phone invites are coming soon" as soon as it is pressed, before anyone types a number. The app logs that someone wanted it, and which session, so that Fred can count it. It stores no number.

An invited player has "Send again", which makes a new link and stops the old one. When the email could not be sent, the row says so. "Remove" takes any player off, and their link stops.

**The email:** plain text, from the app's usual sender. The subject is "Fred invited you to play doubles", or "singles", or "tennis" for either. It has the time, who plays, the court when there is one, the link, and a line for someone who does not know the sender. The time is in the time zone of the person who sent it, and names that zone.

**Who plays:** the page draws a court with one place for each player, which is the large version of the small court in the calendar.

| | Places |
| --- | --- |
| Singles | Fred, Maybe you? |
| Doubles | Fred, Alice, TBD, Maybe you? |
| Either | Fred, Maybe you?, and two lighter places: "TBD if doubles" |

- A confirmed player has a filled place. Someone else who is invited shows as "Olive?". An empty place shows "TBD".
- After "I'm in", "Maybe you?" becomes the person's name.
- "Either" becomes doubles by itself when a third player confirms.
- In the email, and for screen readers, the same is one line, such as "Doubles: Fred, Alice, TBD, maybe you?".

**When it is full:** the first to say yes get the places. The page then says "Full" and the button is "Join the waitlist". When someone leaves, the first who waits moves up. Someone added as a confirmed name can wait too.

**The waitlist email (Fred, 2026-12-27):** whoever moves up gets one email that says so, with the time, the court, who plays and a link to say no. It goes out when a player leaves or is removed, and when singles become doubles. Someone added by name only has no address, so the page alone shows it.

**The page behind the link:** who asks, when, where, and who plays. Two buttons: "I'm in" and "Can't make it". Opening the page changes nothing, because some mail programs open links by themselves. The same link shows the answer later and can change it. After an answer there is a link to sign in.

**With an account:** an invited person who has an account also sees the session in their list, with the same two buttons. Until they answer, the session shows the name that was typed, so it does not tell that the address has an account.

**Declined:** the player stays on the session as "can't make it", so that you know to ask someone else.

## Rules

- Only the person who made a session adds, invites again or removes players.
- Only that person sees the address that they typed. Everyone on the session sees the name. The app never says whether an address has an account.
- One link opens one invitation, and shows only that session. It works until the session begins.
- Signing in with the invited address puts the session in that account.
- Limits, because anyone can make an account and the app sends the email: 20 emails a day for each person, 3 for one address on one session, emails about a place from the waitlist have the same two limits, counted apart, and names of at most 60 characters without a web address in them.
- Logs hold no address, name or link.

## Data

- `Confirmation`: `playerId` may be empty. New: `guestName`, and `confirmedAt` for who came first. A new status, `declined`, beside `confirmed` and invited.
- `Schedule`: new `format`, which is `singles`, `doubles` or `either`. Sessions from before become `either`, because nobody was asked.
- `Invitation`, new: the confirmation, the address, the hash of each link that works, the time zone of the person who invited, and whether the email went out.
- `InviteEmail`, new: one row for each email, for the limits. It stays when a player is removed, so removing and inviting again does not get around them.

The migration only adds and loosens, so the live code keeps working while it runs. The old code does not show a player without an account.

## What can still go wrong

- **The email lands in spam.** The person who invited sees "invited" and can ask in another way.
- **A forwarded email** lets someone else answer. The answer can be changed, and the link shows nothing else.
- **A session moves after someone said yes.** They see the new time on the page, but get no email. That is the first thing to add next.
- **Previews:** an email from a preview is a real email, but only Fred can open its link.

## How it runs

1. Page sends the name, the address and the time zone to the app.
2. App checks that the session is that person's, and the limits.
3. App saves the player and the invitation in the database.
4. App asks Resend to send the email, then saves whether it was sent.
5. Invited person opens the link. The secret is after `#`, so it is in no log. Page sends it to the app, which finds the invitation by its hash.
6. Invited person presses "I'm in". App saves the answer in the database.

Does not touch: the preview build, the live build, GitHub

## Decisions the agent will make

- The secret has 128 random bits and is stored as a SHA-256 hash.
- The log line for the phone button is `invite.phone_wanted`, with the ID of the session.
- The waitlist email has a link of its own, because the database cannot show the first one again. Both work.
- When that email fails, the change stays, and only the log says so.
- When Resend fails, the player stays, with "not sent" and "Send again".
- When an address gets an account, a step after sign-up connects its invitations.
- A guest and an account on the same session with the same address are one player.

## Checks

- Unit tests: who has a place and who waits, for singles, doubles and either; the text of the email, the names that are refused, the secret and its hash.
- Database tests: each change as the owner, a player, a guest with a right, wrong, old and removed link, and someone who does not take part. The limits. The migration on data from the old app.
- Browser tests on GitHub, on a phone and a desktop width: add a confirmed name, invite, press Phone, see singles, doubles and either, fill the last place and wait, answer without an account, change the answer, sign in and find the session.

One pull request. Fred tries it on the preview, with an address of his own, before he merges.
