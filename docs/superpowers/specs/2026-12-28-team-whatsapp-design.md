# Answers on WhatsApp, for a team

Status: approved on 2026-12-28 together with [invites for a team](2026-12-28-team-invites-design.md), which this builds on.

## Why

The teams already talk in a WhatsApp group. Fred wants a player to answer there with as little effort as possible, and no setup before the first answer. A bot cannot join a group that exists, so the organizer posts a link, and each person answers in their own chat with the app's number.

## Before and after

```
With email                     With WhatsApp
----------                     -------------
Organizer posts a link         Organizer posts both links
        |                              |
Page of the session            Chat opens, "I'm in" is typed
        |                              |
Name, email, code              Press send
        |                              |
In. New: waits for a yes       In. New number: waits for a yes
        |                              |
The page shows the names       The app sends the names
```

## Approaches

1. **Join by the message itself, without an account.** WhatsApp says who writes, so a person needs no code. Picked, because one press is the whole answer. [Tried on one iPhone](../../whatsapp-research.md).
2. **WhatsApp as a way to sign in to an account.** One player would then be one person in both places. An account needs an email address today, so everyone would need a setup step. Not now.
3. **Emoji on a post in the group.** Not possible: an official bot cannot be in a group that a person made.

## One player on one session

The states are those of [the first part](2026-12-28-team-invites-design.md#one-player-on-one-session). Only these differ:

| Moment | What the app writes in the chat |
| --- | --- |
| "I'm in", known number | You're in, or the number on the waitlist. Time, court and names. A button for the other answer. |
| "I'm in", new number | The same without names, and why: only the team sees names, and the captain can add them |
| The yes | The names |
| The no, or removed later | That they are no longer on the list |
| A place opens up | That they play now |
| Anything else that they write | How they stand in their next session, or how to join one |

## What people see

- **The team's page:** the captain has "Add phone number", and sees the numbers. Others see only the names.
- **Where the page asks about someone new:** their number too, for the captain and the organizer, because people choose their own name on WhatsApp. It is also there when you press their name.
- **The post for the group:** the WhatsApp link first, then the link for those who want to use email.
- Without the settings for WhatsApp, no page mentions it.

## The data

- `WhatsAppPerson`: the number, Meta's own ID for the person, and when they last wrote.
- `TeamPhone`: whom the captain knows. It holds a number, or the person when the number is hidden.
- `WhatsAppMessage`: the IDs of the messages of the last 8 days, because Meta can send one twice.
- `Confirmation.whatsappPersonId`: a player on WhatsApp has this in place of an account.

## Limits

- Meta lets the app write for 24 hours after a person's last message. A later yes or a new place does not reach them until they write again. A template that Meta accepts would fix this.
- One person who uses both email and WhatsApp counts as two players. The organizer removes one.
- When someone turns on a username and hides their number, a number that the captain typed does not match them, unless the app has seen it before.
- A session that moves or is deleted tells nobody, as with email.

## Before it goes live

It needs a phone number that is not on WhatsApp now, a business account at Meta, and a display name that Meta accepts. The README has the steps. Until the build has `WHATSAPP_NUMBER`, a merge changes nothing that people see, except the empty tables.

## Decisions the agent made while building

- The link uses the same secret as the group link, so "Turn off" stops both.
- The order of the line is the time at which the message reaches the app, by the clock of the database, because [WhatsApp's time means different things](../../whatsapp-research.md#the-two-answers).
- Each message must carry Meta's signature, or the app does not read it.
- When an answer fails halfway, the app tells Meta, and Meta sends the message again.
- An emoji gets no answer.
- The captain's own name for a number wins over the name on WhatsApp.
- Adding a number also ends the wait of someone who waits with it already.

## Checks

- Database tests in `db/whatsapp.db.test.ts`, with the captain, the organizer, an outsider, a known, a new and a hidden number.
- Unit tests in `lib/whatsapp.test.ts` for what comes in from Meta and what goes out.
- One browser test on GitHub for the whole way, with a stand-in for Meta.
- With the real WhatsApp, only on Fred's Mac with Meta's test number.
