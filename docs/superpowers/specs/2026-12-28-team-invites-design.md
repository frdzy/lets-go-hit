# Invites for a team

Status: approved on 2026-12-28. The second part is [answers on WhatsApp](2026-12-28-team-whatsapp-design.md).

## Why

A link in a group chat can be forwarded, and it still opens for someone who left the team. Fred wants more than "knows the link" before someone sees who plays.

## Before and after

```
Today                          Team session
-----                          ------------
Organizer posts a link         Organizer posts a link for the team   (A)
        |                              |
Anyone who opens it            Anyone who opens it
sees the names                 sees no names
        |                              |
Code by email                  Code by email                         (E)
        |                              |
In: first to say yes play      In: first to say yes play             (B)
                                       |
                               If new: captain or organizer
                               says yes                              (C)
                                       |
                               Sees the names of this session
                                       |
                               Captain can also add them
                               to the team                           (D)
```

| Choice | Agreed |
| --- | --- |
| **A. Is there a team in the app?** | Yes: a name, a captain and members. The organizer of a session does not need to be the captain. |
| **B. Does a new person hold a spot while they wait?** | Yes, from their own "I'm in". |
| **C. Who can say yes?** | The captain, or the organizer of that session. |
| **D. How far does a yes count?** | One session. The captain gets an extra choice: add the person to the team. |
| **E. What is first?** | Sign-in by email. Then a stacked branch adds WhatsApp. |

## One player on one session

| State | What the player sees | Goes to |
| --- | --- | --- |
| Has the link | Time, court, which places are taken. The team's name in place of the organizer's. | On the team: In. New: In, waits for a yes. |
| In, waits for a yes | The same, their own place or number on the waitlist, and why the names are missing | Yes: In. No: off the session. Can change the answer, and still waits after it. |
| In | The names | Can't make it, and back. The organizer can remove them. |
| Off the session | The link says that they can't join | |

A person on the team never waits, and sees the names as soon as they open the link and are signed in.

## What people see

- **Teams**, a new tab: the teams that you are on, and "New team". Its maker is the captain.
- **A team:** its members, and "New session". The captain also sees who waits for a yes in which session, can remove a member, and can change the name.
- **A session** gets "Team" in its form, for people who are on one.
- **What a guest sees:** the other players are "Player" on the court. The list has the guest's own row, and "2 other players. Only the team sees names. On the team? Ask the captain to add you." It does not say that they wait, because they have nothing to do.
- **Next to a guest who waits:** "Add to the team" (captain), "Show names" (a yes for this session) and "Remove" (a no). Next to someone who is in, but not on the team, the captain has "Add to the team".

## The data

- `Team` and `TeamMember` are new. The captain is a member too.
- `Schedule.teamId` is empty for a session without a team.
- `Confirmation.waitsForYes` is apart from `status`, because the person is in line from their own yes on.

The live code ignores all of them, so it works while the migration runs.

## Not in this part

- Flex league singles, text messages, and one player who signs in two ways.
- Deleting a team, or giving it another captain. A session whose team is gone would show its names to whoever has the link, so this needs a rule first.
- A message to the new person about the yes or the no. The page shows it.

## Decisions the agent made while building

- The names are hidden on the server, in the one place that reads sessions, so also in the calendar, in the data of each page and in the waitlist email.
- The organizer gets an email about the first person who waits, and the next one only after everyone has an answer. At most ten for one session.
- When the organizer typed a name, such as "Gus", and a new Gus joins, the page does not ask "Is that you?", because the question would show a name. The organizer sees both and removes one.
- An invite by email needs no other yes, because the organizer typed the address.
- The captain sees "Add to the team" only after a player's own answer. Before that, it would tell which addresses have an account.
- The captain can say no to someone who waits. After a yes, only the organizer removes a player.
- A session keeps its team when the captain takes its organizer off the team. Without a team, nobody waits any more.
- Someone who leaves the team keeps the sessions that they are in.

## Checks

- Database tests in `db/teams.db.test.ts`: each state, each button as the wrong person, and that no name is in what a new person gets.
- One browser test on GitHub, phone and desktop, for the whole way: a team, its link, someone new, yes, no.
