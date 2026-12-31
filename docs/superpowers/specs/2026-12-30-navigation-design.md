# Navigation, and the page for visitors

Fred asked for it on Dec 30, 2026, and chose from working drawings.

## Before and after

| Step | Before | After |
| --- | --- | --- |
| **Signed out** | | |
| Open the site | Logo and a black "Sign in" | Logo and "Sign in" with a border |
| Look at the page | "Got a court?" and "Get started" | "Got a court?", a picture that moves for each type of game, and "Set up a game" |
| Press the button | Sign in, then an empty calendar | Sign in, then the form for a new session |
| **Signed in** | | |
| Look at the top | Three rows: name and "Sign out", then the pages, then "Calendar" and "New session" | Phone: logo, "New session" and a menu. Large screen: a bar on the left with all of it |
| Go to another page | Press it in the second row | Phone: open the menu, then press it. Large screen: press it on the left |
| See past sessions | The "Past" tab | "Past sessions" in the menu or on the left |
| Scroll the list | This week stays in place | The calendar scrolls away too. A button brings it back |
| Open a session | Its own page, with "Calendar" to go back | The same |

## What Fred chose

- A bar on the left on a laptop, always there, in place of a menu.
- No week that stays in place. Each row of the list has its own date, so the week only repeated it. This replaces the choice of Dec 28.
- "Got a court?" as the headline. The point is one link for many groups, first come, first served, because a single chat can count its own reactions.
- One picture for each type of game. Pickup and Flex league come first, because the app does both today.

## Later

- **Team practice** as a third type. A team chat already says who is in. What it cannot do is keep the next practices in one place. The app cannot either: someone sees only the sessions that they are on, and there is no link for all of a team's sessions.
- **Who waits for an answer.** "I'm in" is only in the row of a session, so an invite for next month is far down the list.
- **A new court in the form of a session.** Then "Courts" could leave the menu.
- **"Share a link with your groups"** on the page of a session, in place of "with a group".

## Decisions the agent made while building

- The bar on the left begins at 1024 pixels. A smaller screen gets the menu.
- The bar on the left also stays next to a session. The menu does not: there, the way back has the top of a phone.
- The bar at the top stays in place on every page of a phone, and scrolls away on a low screen.
- The browser's own popover opens and closes the menu. So a press next to it and Escape work without code of ours, also before the scripts load.
- "New session" is on every page. On the page of a team, the button for that team is now called "New team session".
- The name of the person is no longer at the top. It is under "Your account".
- The picture is our own code, without a library. It stops when it is out of sight or after a tap, and for someone who wants less motion only the ball moves, in a straight line. The ball stays because it shows which yes fills which place. The pause after a place is longer than the time from a yes to its place. If not, the place seems to change before the yes.
- Someone new gives a name before they make a session, because other players see it.
