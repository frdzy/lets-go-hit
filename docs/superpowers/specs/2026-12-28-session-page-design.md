# The page of a session

Fred, 2026-12-28: "take another rev to redesign layouts, focusing on the user stories, thinking about primary vs secondary vs tertiary info and actions". He chose the layout "answer first" with black buttons, and tried it on his phone. The bar at the bottom "feels really good", but the large court was "definitely less elegant" than the small one in the list. From four wireframes he then chose 10.3, "The week first".

The small court works because it has no words, leaves air around each place and keeps the shape of a court. The large one had a name in each place, so it looked like a table. So the page now uses the small court, and the names are a line of text.

On a large screen he found the bar "in the mid-right" jarring, and asked for "a consistent content width in both list and detail view". He chose what stays in place while a page scrolls: in the list "the site name, sign out button, calendar, new session button, and one line of the upcoming calendar", and on a session the way back and the bar.

## Before and after

| Step | Before | After |
| --- | --- | --- |
| Open the page | Two rows of menus, then one small line with the date | The week with the small court in its day, as on the calendar. Under it the day and the time. |
| Answer | A button in your row, in the list | One bar that stays at the bottom of the screen, with your state and your button |
| Check the week | Not on the page | At the top: this week with today, and the week of the session |
| Tell a player from a button | Both are solid green | Black is always a button. A player is only a name. |
| See who plays | The court, then the same names in a list | One line with the names, and one for each other answer. The small court shows how full it is. |
| Go there | The court comes last | Directions, next to the place |
| Fill the places | Three invite buttons, and two on each player | One "Invite". Press a name for "Send again" and "Remove". |
| Let someone new in | Buttons in that person's row | The bar asks the captain |
| Edit or delete | Two buttons at the end | Edit at the top. Delete is on the edit page. |
| Find who made it | A row of its own | The last line, with who booked the court |

## What each person needs

| Story | First | Second | Third |
| --- | --- | --- | --- |
| Everyone reads | The day, the time, the place. Am I in? | Who plays, places left, which week that is, when the court ends | Who organizes, who booked, the team, who can't make it |
| Quick answer: a player who was asked | I'm in, or Can't make it | Directions | |
| Team session: a player who is in | Nothing to do | Can't make it, Directions | |
| New session: the organizer | Add a court, then Invite | Send again | Edit, Delete, Remove, turn off the link |
| Only the team: the captain | Add to the team, or Show names | Can't make it | Remove |
| Only the team: a new guest | Nothing to do | Can't make it, and why the names are hidden | |

Flex league singles fits the same page. To hide the names there is not part of this.

## Data

No change to a table. The page now also reads who holds the reservation, and the address of the court. Today that is always the organizer. Someone who may not see names gets no name of a booker either, and the pages of the links and the emails get neither of the two.

## Decisions the agent will make

- "Directions" opens Google Maps in a new tab, with the name and the address of the court. A court without an address has no button.
- "Invite" and a pressed name open in the bar, not in a window over the page. So a message about a refusal stays in sight, and the page can still scroll.
- When more than one new person waits, the bar asks about one at a time.
- The way back and "Edit" take the place of the header on a session, at every size.
- The one line of the calendar that stays is this week. The other two weeks scroll away with the list.
- On a screen lower than 34rem, such as a phone on its side, the top of the list scrolls away too, because it would leave no room for the sessions.
- On a large screen, two buttons in the bar go next to the words, as one button does.
- The pages of the links use the same small court and the same line of names, so there is one picture of a session. The line in the emails stays as it was.
- The small court is green, as on the calendar. The yellow for players is gone with the large court.
- A name that the person can do something about is underlined.
- Someone who is asked or can't make it reads that in the bar, not also in the lines of names.
- The maker reads how many places are open in the bar. Everyone else reads it next to "Doubles".
- A session in an earlier week shows no week, so it has no small court either.
- "Singles or doubles" with two players says "2 more for doubles", because they can play already.

## Checks

- Unit tests: the words of the bar, the places left, the lines of names, the weeks, how far away a day is, the last line.
- Database tests: who booked, also when it is not the organizer, and that a new guest learns no name from it.
- Browser tests on GitHub, phone and desktop: all flows of the page, the order of the parts, and that all of a new session is in sight on a phone without scrolling.
