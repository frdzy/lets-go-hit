# Decisions

One entry for each settled choice: a heading with the date and the choice, then the reason in a line or two.

## 2026-12-25: Move from RedwoodJS to TanStack Start on Cloudflare Workers

The choices are in [pull request 18](https://github.com/frdzy/lets-go-hit/pull/18), under "What the switch means".

## 2026-12-26: Connect to Neon without Hyperdrive for now

It is one part less to set up before going live. The cost is a new database connection for each request, about a second for a page that needs data. Hyperdrive is in the README under "Next".

## 2026-12-26: A merge to main deploys the live app, with its migrations

Cloudflare does it, so no key is in GitHub. Migrations run by themselves, because one forgotten step would put new code on an old database. The cost: the build for main holds the login of the live database. See [the design](superpowers/specs/2026-12-26-auto-deploy-design.md).

## 2026-12-26: An invited person answers from the link in the email, without an account

One press is less to ask of a friend than a second email with a code. The cost: someone who gets the email forwarded can answer for them. See [the design](superpowers/specs/2026-12-26-invites-design.md).

## 2026-12-26: The first to say yes get the places

A session is singles, doubles or either. Whoever says yes after that waits, and moves up when someone leaves. Nobody sets the waitlist by hand.

## 2026-12-27: A group joins with one link, and a code by email says who each person is

Everyone in a group has the same link, so it can open the session but cannot say who someone is. The code is asked for once in 90 days. The cost: some people stop there, and the person who made the session can add their names. The database keeps only a hash of the link, as for invites, so a copy of the database holds no link that works. The secret is after `#`, so it is in no log, and a chat shows the same title for each link. See [the design](superpowers/specs/2026-12-27-group-link-design.md).

## 2026-12-28: In a session of a team, someone new sees no names until a yes

A link in a chat can be forwarded, so it does not show who plays. Someone who is not on the team is in line from their own yes, and the captain or the one who made the session says yes or no. That yes ("Show names") is for one session, and only the captain adds people to the team. The guest has nothing to do meanwhile, so their page does not say that they wait. It says why the names are missing, and who can add them. The cost: someone new holds a place until the answer. See [the design](superpowers/specs/2026-12-28-team-invites-design.md).

## 2026-12-27: One calendar, where a session and its booking keep their own times

The end of a session is a target and may be empty, because people play longer when the court is free. The end of a booking is a hard limit. So a reservation stays its own record, but it no longer has a page: it is part of a session and goes with it. See [the design](superpowers/specs/2026-12-26-calendar-design.md).

## 2026-12-28: The page of a session opens from the week

People come from the calendar, so the page begins with the same week and the same small court, and that day opens into the time, the place and the players. The answer stays at the bottom of the screen and the way back at the top. The names are in one line, because names on a large court made it look like a table. What only the organizer needs is one press away. Both pages are one column of the same width at every size, because the time looked lost on a wide page. The cost: a large screen shows no more than a phone, and the other pages are one press further away. Buttons are black, so nothing else looks like one. See [the design](superpowers/specs/2026-12-28-session-page-design.md).

## 2026-12-28: An odd ending of an address gets a warning, not a refusal

Someone who types `.ccom` can fix it right away, in place of a wait for a code that cannot come. The page compares the ending with a short list, so it asks no server. The list is not complete, so the same address goes through the second time. The cost: a slip before the dot, such as `gmial.com`, gets no warning. The message after it asks people to check their spelling. The app cannot skip addresses it does not know, because the first code makes the account.

## 2026-12-30: A bar on the left on a large screen, a menu on a phone, and a calendar that scrolls away

Three rows at the top left a phone little room for the sessions. Now one row has the logo, "New session" and a menu, and nothing else stays in place. A large screen has the room, so there every page is in sight on the left. The cost: on a phone, another page is one press further away, and so is another day once the calendar is out of sight. See [the design](superpowers/specs/2026-12-30-navigation-design.md).

## 2026-12-30: A visitor sees how one link fills a court

A single chat can count its own reactions, so the page shows what a chat cannot do: one link in many chats, and the places go to the first who answer. It has only the types of game that the app can do today. See [the design](superpowers/specs/2026-12-30-navigation-design.md).

## 2026-12-30: The app is called Got a Court, and its logo is the small court in a chat bubble

The court is the mark that a session with a booking and three of four players already has in the calendar: there is a court, and one place is open. The bubble makes it a message, because the name is what a friend asks in a chat. Without the bubble, the court looked like a window, and the same mark would mean both a session and the app. The repository and the Worker keep their old names, because a new name for the Worker would make a second one.

## 2026-12-30: The app moves to gotacourt.com, and the old address stops

There are no real users yet, so nothing sends the old address on to the new one. The cost: a link in an old invite no longer opens. Emails moved to the new domain too, once Resend had verified it, because sign-in needs them.

## 2026-12-31: The start page shows what happens in the app and what happens in the chats

People saw a court and chats, but not that the app sends nothing by itself: the organizer takes the link to the chats, and the players come back with it. So the picture has a place for each. It does not show the waitlist, because that makes a game among friends look formal. It ends when the court is filled. The waitlist still works as before. See [the design](superpowers/specs/2026-12-31-in-and-out-design.md).

## 2026-12-31: What ends a session or its link is under "Edit / Cancel"

"Turn off the link" next to "Share the link" looked like something the organizer has to do once a court is full. Nobody has to. The cost: it is one page further away for someone who does want it.

## 2026-12-31: One link offers several courts, and each player takes one

In a flex league, an organizer has a few open courts and many opponents. One message with one link fills them faster than one link for each court. It starts from the calendar and not from a session, so that a group that is asked for Thursday does not get Saturday by mistake. One court for each player, so that the fastest one cannot take all. Full courts show no names, because opponents need not know about each other. The cost: a partner who wants two courts needs an invite of their own for the second. See [the design](superpowers/specs/2026-12-31-one-link-several-courts-design.md).
