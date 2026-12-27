# One calendar for schedules and reservations

Status: proposed on 2026-12-26. Fred asked for the pull request on 2026-12-27. Built on top of [invites](2026-12-26-invites-design.md).

## Why

Fred wants Schedules and Reservations in one place that reads like a calendar. Today one tennis session is two records. A new reservation also makes a schedule, so the session shows on both pages, and a new time on one does not move the other.

## Goals

- One page, Calendar, shows the next three weeks and every session that is coming.
- One glance answers: when do I play, do we have a court, do we have enough players?
- One page and one form for a session and its court. The two times stay apart, because they mean different things.

## Not goals

- Invites. They come first, in their own design and pull request.
- A month view, a view by the hour, repeating sessions, or a link to other calendars.

## Approaches

| Approach | For | Against |
| --- | --- | --- |
| **A session, with its reservation as an optional part (proposed)** | One page and one form. Each time keeps its own meaning. The migration copies no times. | Two records stay in the database. |
| One record for both | Fewer tables | One end time can't be both a target and a hard limit. |
| Only draw both on one page | Least work | Two forms stay, and there is no place for walk-ons or singles and doubles. |

Layouts that Fred saw: month and list, one week and list, week by the hour. Fred asked for three weeks of strips and a list, and chose the small court over a circle that fills up.

## What people see

**Tabs:** Calendar and Courts. Schedules and Reservations go away.

**Strips:** three rows of seven days, from Sunday of this week. Today is tinted. Under a date there is one small court for each session, and a second one goes below it.

- The outline is the court: solid is booked, dotted needs a court, dashed is a walk-on attempt. The big court on the page of a session or an invite has the same outline.
- The sections are the players: two for singles, four for doubles. A session that can be either has two, and gets four when a third player confirms. A confirmed player fills one. Someone invited does not.
- "+2" at the corner means that two people wait for a place.
- A tap on a day with a session goes to it in the list. A tap on an empty day opens a new session on that day.

**List:** every coming session, also those after the three weeks. Each has the same small court, then the start, the court ("Riverside Club until 6:30 PM" when it is booked), the players and who waits. "Add court" shows on your own session that needs one. "I'm in" shows when you are invited.

**Past:** stays as a list, without strips.

**New session:** begin, singles, doubles or either, the court, the other players, and an end if you want one.

- **Needs a court:** nothing more to fill in.
- **Booked:** which court, from when, until when. All three are required.
- **Walk-on:** which court.

**End times (Fred, 2026-12-26):** the end of a session is optional, and a target when it is set, because people can play longer when the court is free. The end of a reservation is required, because it is a hard limit.

**Other players:** come from "Add confirmed name" and "Invite a friend". See the design for invites.

**Waitlist:** comes with invites. The first to say yes get the places.

## Rules

- As today, only the person who made a session changes it, and only its players see it. A player with an account confirms for themselves.
- Each mark has a text for screen readers, such as "Needs a court, 1 of 2 players".
- The server does not know the time zone, so the strips fill in once the page has loaded, and keep their height until then.

## Data

`Schedule` gains `endTimestamp` (may be empty) and `walkOnCourtId`. Its `format` comes with invites. `Reservation` stays as it is, and a schedule still points to it. A schedule with a reservation is booked, one with a walk-on court is a walk-on, and one with neither needs a court.

The migration only adds, so the live code keeps working while it runs:

- Existing sessions have no end.
- A reservation without a schedule gets a session that begins with it, with its owner as the first player.
- No existing time changes. Where a session begins outside its reservation, the page shows both times and the person fixes it.

To undo it, revert the pull request. The old code ignores the new columns.

Old links: `/schedules/<id>` still opens the session. `/reservations` and what is below it go to the calendar.

## Checks

- Unit tests: the state of each mark, who waits, and the three weeks over New Year and a clock change.
- Database tests: the migration on data shaped like the old app's (a schedule without a reservation, a reservation without a schedule, two schedules on one reservation, more than two players), and each query as the owner, a player and someone who does not take part.
- Browser tests on GitHub, on a phone and a desktop width: strips, list, adding a court, and two sessions on one day.

One pull request. Fred tries it on the preview before he merges, and the merge puts it live.

## Decisions the agent made

Each is easy to change. Fred has not looked at them one by one yet.

- **A booking goes with its session.** Deleting a session, or changing its court to a walk-on or none, also deletes its reservation, because no page would show it any more. The app never cancels anything at the club.
- **Two times to change.** When a booked session moves, the booking keeps its time until the person changes it too. The page then shows both times.
- **After "Save", the page of the session opens.** That is where the other players come in.
- **A tap on an empty day** starts the new session at 6 PM.
- **Days earlier in this week** still show their sessions. A tap there opens the session, because the list no longer has it.
- **A court for a walk-on stays**, like a booked one: nobody can delete a court that a session uses.
- **The word is "session" on every page.** The table and the addresses keep "schedule", so old links work.
- **The email and the page of an invite** also say "Walk-on at" a court.
