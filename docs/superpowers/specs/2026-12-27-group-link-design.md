# Invite a group with one link

Status: approved on 2026-12-27, with the choices "only a hash" and "a code by email".

## Why

Fred wants an open invite for a group, so that people can add themselves. Today Fred must type each person's name or email address, and one link opens one invitation.

## Before and after

Before, one secret does two jobs: it opens the session, and it says who you are. In a group everyone has the same link, so it can only do the first job.

**Before: invite a friend (live today)**

```
Fred types Olive's address
        |
App emails Olive a link of her own
(database keeps only its hash)
        |
Olive opens it
        |
Link is right = this is Olive
        |
      I'm in
```

**After: invite a group**

```
Fred makes one link
(database keeps: choice A)
        |
Fred posts it in the group
        |
Anyone opens it
        |
Link is right = may see this session
        |
Who are you? (choice B)
        |
      I'm in
```

| Choice | Options |
| --- | --- |
| **A. What the database keeps** | **1. Only a hash (chosen)**, as today. 2. The link itself. |
| **B. How we know who you are** | **1. A code by email (chosen)**, once in 90 days. 2. A typed name, so the link alone is enough to take a place. |

## Goals

- Fred posts one link in a group chat. Anyone who opens it can take a place.
- Each person is on the session once, and can change the answer later from any device.
- Fred stays in control: turn the link off, make a new one, remove a person.

## Not goals

- A saved group that you invite again and again. See "What "group" means".
- Asking Fred to approve each person before they get a place.
- A message to Fred when someone joins, or to players when a session moves or is deleted. The second one is still missing for invites too, and matters more with a group.
- A WhatsApp bot, or a preview card. See "Later".

## Choice B: how a person joins

| | Email code (chosen) | Name only | Name now, email later |
| --- | --- | --- | --- |
| First time | Name, email, code | Name | Name |
| Next time | One press, for 90 days after the last visit | Name again | Name, or one press with an email |
| Change the answer on another device | Yes | No | Only with an email |
| Waitlist email | Yes | No | Only with an email |
| In their calendar | Yes | No | Only with an email |
| Join twice | One place for each address | Easy, by mistake or on purpose | Easy without an email |
| Take someone's name | The name is free text, but Fred can remove the account | Easy | Easy without an email |
| Fill every place | Needs a real inbox for each place | One person in a minute | One person in a minute |
| To build | Least new: the sign-in exists | A new kind of player with a key in the browser | Both of the others |

**Why the code:** a group plays more than once, so the code is asked for once and then it is one press. An invite by email could skip the code because the email itself proved the inbox. A link in a chat proves nothing.

**What it costs:** some people will stop at the code. For them, "Add confirmed name" is already there: they say yes in the chat and Fred types the name.

## What "group" means

| | One link for one session (chosen) | A saved group |
| --- | --- | --- |
| What you do | Post a link for each session | People join the group once, and each new session goes to everyone |
| Good for | Any chat, also people you play with once | The same people each week |
| Needs | Three columns | Tables for groups and members, emails to everyone, a way to leave, rules on who can post |

The saved group can come later without redoing this, because everyone who joined has an account by then. That is only true with the email code.

## What people see

**1. Your session.** A third button, next to the two that are there:

```
[Invite a friend] [Invite a group] [Add confirmed name]
```

"Invite a group" makes the link. In its place you then see:

```
Group link
[Share link] [Turn off]
```

"Share link" opens the share sheet on a phone, with a message that is typed already: "Tennis on Tue, Dec 29, 6:00 PM, Riverside Club, doubles. Join here:" and the link. You can change it before you send it. On a computer, it copies the same text. The link also shows on the page until the page closes. After that, "Share link" makes one more, and the ones from before keep working. "Turn off" asks first, and stops all of them.

**2. The link, for someone new.** Opening it changes nothing.

```
Fred is looking for players
Tue, Dec 29, 6:00 PM
Riverside Club until 7:30 PM

Doubles
[ Fred ]  [ TBD        ]
[ Gus  ]  [ Maybe you? ]

[I'm in]
```

**3. After "I'm in"**, only for someone who is not signed in: name and email, then the code. The code puts them on the session, with no extra press.

**4. Then the page of the session opens**, the one that players have today, with "Can't make it". Opening the link again goes there too.

- **Full:** the button is "Join the waitlist", as today. If the last place goes while someone types the code, they get the next place on the waitlist, and the page says so.
- **Link off, or the session has begun:** "This link no longer works. Ask the person who sent it for a new one."

**In the chat:** the time and the court are in the message. The link's own preview is the same for every session, "You're invited to play tennis", and tells nothing about this one.

## With what is there

- **Named invites:** the first to say yes get the places, as today. An emailed invite does not hold a place, so someone from the group can take it first.
- **The same person by email and by link:** with the same address it is one player. With another address it is two, and Fred removes one.
- **A confirmed name:** when Fred typed "Gus" and a Gus joins by link, the page asks "Fred added Gus already. Is that you?" Yes takes over that place, so it is not counted twice. It asks only for names without an email address.
- **Singles, doubles, either:** the same rules. With "either", the third person to join makes it doubles.
- **Waitlist email:** goes to the address of the account, and its link opens the session.

## What changes in sign-in, and what does not

| | |
| --- | --- |
| Changes | Sign-in can happen on the page of the link, asks for the name in the same step, and stays on that page. Today it always ends on the calendar, and asks for a name after. |
| Stays | The code by email, 90 days, who can make an account, and the limits on codes. No new way to sign in. |

So most of the work is in invites, not in sign-in.

## Choice A: a hash, or the link itself

The question: the database already holds names, addresses, times and courts as plain text. So what does a hash protect?

| | Only a hash (chosen) | The link itself |
| --- | --- | --- |
| Someone gets a copy of the database, such as a backup | They can read everything, but have no link that works | They can read everything, and can open each link that is on |
| What a link adds for them | Nothing | With a code by email: they can join as themselves, and Fred sees them. With a typed name: they can join as anyone. |
| Someone can change the database | No help | No help |
| "Share link" on another day | Makes one more link | Shows the same link |

**Against the hash:** it protects no data, because a link shows less than the database does. With a code by email, a stolen link is worth little.

**For the hash:** reading and acting are not the same. A stolen copy should let nobody act in the app, and emailed invites keep to that today. There the hash matters more, because the link alone answers for someone. One rule for all links is easier to keep than two, and a later change, such as joining with only a name, cannot weaken it by accident.

**Cost:** the app cannot show a link again. So on another day "Share link" makes one more, as the waitlist email does today.

**The hash does not help with logs.** A log would hold the link itself. That is why it goes after `#`, see the next part. Each one covers what the other does not.

## Where the secret goes (changed on 2026-12-27, after Fred's question)

The first version had the secret in the path, only so that the chat could show the time and the court in the link's preview. Fred: "it's more stuff logged". The card is out for now. A chat app fetches a preview without anyone signed in, so whatever the preview shows is open to anyone who has that address.

| Way | Preview | Secret in Cloudflare's logs |
| --- | --- | --- |
| **After `#` (chosen)**, as in emailed invites | The same for every session | No |
| A public ID in the path, the secret after `#` | Time and court of this session | No, but the ID opens the time and the court to anyone who has it |
| The secret in the path | Time and court of this session | Yes |

- With the first way, the message that "Share link" types says the same as a preview would.
- The second way is for a card later, see "Later".
- An app can sign in to make a preview only where the chat has a way for that, as Slack does. WhatsApp's page on previews describes none.
- Guessing is not the weak point: the secret has 128 random bits, a random UUID has 122. The secret signs nobody in. It shows one session, and taking a place needs the emailed code.

## Rules

- Only the person who made the session makes the link, sees it and turns it off.
- **A stranger with the link** sees who asks, when, where and the names of those who said yes. This is less than what an emailed invite shows, which also has those who have not answered. They never see an email address or another session. Hiding the names until sign-in would protect little, because anyone can sign in.
- To take a place, a person needs an inbox that gets the code.
- The person who made the session sees the name of someone who joined, not the address.
- Someone who is removed cannot come back through a link with that account. A named invite still works. With another address they can come back, so for a stranger, turn the link off too.
- A link adds nobody once 24 people are on the list of a session. The page then says that the list is full.
- The link works until the session begins.

## Data

`Schedule` gets three columns. No new table.

- `groupLinkHashes`: the hash of each link that works, empty when there is none.
- `groupLinkTimeZone`: of the person who made it, for the waitlist email.
- `groupLinkRemoved`: the accounts that were removed, empty at first.

A person who joins is a `Confirmation` with their account, as today.

**Leftovers in the live database:** an old invite branch had left a table with the name of a new one, which broke a migration. This one adds no table. The old app and that branch have no column with these names, checked in both schemas on GitHub. A test runs the migration on a database with that branch's tables and columns. If it still fails, the live app and its data stay as they are.

**No rule in the database for "once per person":** the old app may have left the same person twice on a session, and then such a rule would break the migration. Two joins to one session already take turns, so the app checks it.

The live code ignores the new columns, so it keeps working while the migration runs. To undo, revert the pull request.

## One pull request

It was two, but without the preview the second one was too small. Separate commits: the data, the button, the page, joining with a code, turn off and remove, the waitlist email, "Is that you?", and one new rule in `AGENTS.md`, under "Plans" (Fred approved the words on 2026-12-27):

> When a design changes how something works, start it with the simplest before and after flow. Use one short line for each step, with the same steps side by side. Mark each open choice at its step, with your pick. The person reviews it before any code.

Fred tries it on the preview, with a `+test` address as the second person, before he merges.

## Later

Goes to "Next" in the README, in the same pull request:

- [ ] A preview card in the chat with the time and the court (Fred, 2026-12-27: not now). It needs a public ID in the link, with the secret still after `#`. A count such as "3 of 4 in" would stay as it was when the link was posted.

This link is the first step of what the WhatsApp research suggested: a link in the group, answered on the site.

## How it runs

1. Fred presses "Invite a group". Live app checks that the session is Fred's and saves the hash of a new secret in the live database.
2. Someone opens the link. The secret is after `#`, so the browser does not send it with the address. The page sends it to live app, which finds the session by the hash and shows it.
3. They press "I'm in" and type a name and an address. Live app asks Resend to send the code.
4. They type the code. Live app makes the account or finds it, and signs them in.
5. Live app locks the session, checks that the link still works and that the person is not on it or removed, and saves them as confirmed.

Does not touch: GitHub, the builds, the page of emailed invites

## Decisions the agent will make

- The address is `/join#<secret>`. The page sends the secret in the body of a request, as emailed invites do.
- One session keeps at most 20 links. After that, "Share link" asks to turn them off first.
- The name of an account that exists wins over the name that the person types.
- The sign-in never says if an address has an account.
- "Can't make it" keeps the person on the list, as for invites.

## Checks

- Unit tests: which names are the same person, the text that "Share link" types.
- Database tests: join as someone new, invited, declined, removed, already in, and the one who made it. A link that is off, old or wrong. Two people and one last place. The limit. The migration on data from the old app and the old invite branch.
- Browser tests on GitHub, phone and desktop: make the link, join with a new address, join when signed in, a full session, turn it off.

## Decisions the agent made while building

- The first press of "Share link" on another day has to make the link before it can open the share sheet. A phone can refuse that, because the press was too long ago. Then the link shows on the page and the next press works.
- The sign-in itself did not change. The page saves the name after the code, with the check that names have everywhere, and only for an account that has none.
- "Turn off" does not forget who was removed.
- Two joins at the same moment take turns. Checked with ten at once for one person: one place.
