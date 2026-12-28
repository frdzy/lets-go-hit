# WhatsApp research: a one-to-one bot

Tested on 27 December 2026 with Meta's Cloud API, its free test number and one phone. The bot was a throwaway demo, and its code is not in this repo.

## TODO
Submitted 27 December at 21:44 (New York). Meta takes up to 24 hours, and emails the admins of the business when it decides.
- [ ] Open [the message templates](https://business.facebook.com/latest/whatsapp_manager/message_templates?tab=message-templates&filters=%7B%22date_range%22%3A7%2C%22language%22%3A%5B%5D%2C%22quality%22%3A%5B%5D%2C%22search_text%22%3A%22%22%2C%22status%22%3A%5B%22APPROVED%22%2C%22IN_APPEAL%22%2C%22PAUSED%22%2C%22PENDING%22%2C%22REJECTED%22%5D%2C%22tag%22%3A%5B%5D%7D&nav_ref=whatsapp_manager) and find `session_invite_demo`. The list shows the last 7 days.
- [ ] Write its category, utility or marketing, in the second answer below.
- [ ] Delete the template, then the keys in the demo's `.env`.

## The two answers

**Is WhatsApp's time the tap or the arrival?** It depends on what was tapped.

| Tapped offline | Tap (watch) | Back online | WhatsApp's time | Arrived here |
| --- | --- | --- | --- | --- |
| Emoji | 21:33:09 | 21:34:00 | 21:33:08, the tap | 21:34:06.5 |
| Button | 21:35:25 | 21:37:00 | 21:37:03, when it was sent | 21:37:04.3 |

This is one clean run of each. The emoji run was offline for 51 seconds, the button run for 95 seconds, not the planned two minutes.

**Does Meta keep the invite template as utility?** Not known yet. It was submitted as utility and accepted for review as utility. The review was still pending when this was written, see the TODO.

## Does a link open the chat with the answer already typed?
**Yes.** Tested on 27 December 2026 on an iPhone 17 Pro, with a link of the form `https://wa.me/<number>?text=<text>`, also given as a QR code.

| Check | Result |
| --- | --- |
| The chat with the bot's number opened | Yes |
| The text was there: `I'm in: Tue 7 PM #TEST1` | Yes |
| One press of send was enough | Yes |

- The `#` must be written as `%23` in the link.
- The bot was off, so this shows the link and the send, not a reply.
- Not recorded: whether a page or a button came before the chat.
- Not tested: Android, a computer, a phone without WhatsApp, and someone who has never written to the number. This phone already had a chat with it.

## The rule for lets-go-hit
A person is in line from the moment our server records their yes. WhatsApp's time is only for logs.
- Someone offline replies when they reconnect. People who were online keep the place they were told.
- Buttons, emoji and the website all follow the same clock.
- Meta can send an event twice. Remember each message id and skip a repeat.
- The reply states the real place, because the clock icon on the phone does not mean that they have one.

The demo still sorts by WhatsApp's time, as first planned.

## What worked
- The invite with two buttons, and the list of three sessions.
- Every button, list pick and emoji arrived with the message it belongs to. Online, they took 1 to 2.5 seconds.
- Adding, changing and removing an emoji sends one event each.
- "I'm in", "Can't make it" and a list pick changed the list, and the bot replied with the place.
- Refusing an event without Meta's signature, tested through the public tunnel.
- Real messages reached the bot while the Meta app was unpublished, although Meta's page says that they do not.
- Meta's WhatsApp MCP server read the test account and submitted the template.

## What didn't, and limits
- WhatsApp's time means different things for buttons and emoji, so it cannot decide the order.
- An emoji can arrive late with an earlier time. Sorted by that time, it moves ahead of people who already know their place.
- WhatsApp's time has whole seconds only. The bot breaks a tie by arrival.
- A changed emoji does not say what it replaced, and a removed one does not say what it was.
- With one phone, the place was always 1 of 1. The order of several people was only tested with made-up players.
- The first message to someone who has not written in the last 24 hours needs an approved template. In this demo the person wrote first.

## Not tested
- Whether a wrong clock on the phone changes the time of an emoji.
- A list pick made offline.
- Sending the template.
