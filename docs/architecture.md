# Architecture

## Parts

| Part | Owns | Must never know |
| --- | --- | --- |
| GitHub | The code, pull requests, who can open one, the browser tests | Any key for Cloudflare, Neon or Resend |
| Preview build (Cloudflare Workers Builds) | Running the preview script for each push to a branch, and the link on the pull request | The login of the live database, the live session secret, a Neon API key |
| Live build (Cloudflare Workers Builds) | For each push to main: the migrations of the live database, the deploy of the live app, then the cleanup of previews | The live session secret, the live Resend key, whether the tests on GitHub passed |
| Preview script (`scripts/preview.ts`) | The database of one branch, the deploy of its preview, and removing databases of branches that are gone | Any database whose name does not start with `preview_` |
| Previews (of the Worker `lets-go-hit`) | One running copy of the app for each branch | The live database, the live session secret |
| Preview databases (a Neon branch) | One database for each git branch | Data of real people |
| Access (Cloudflare) | Who can open the previews | Accounts in the app |
| Live app (the Worker `lets-go-hit`) | gotacourt.com | Previews, the direct address of the live database |
| Live database (a Neon branch) | Data of real people | Previews |
| Resend | Sending the sign-in codes and the invites | Whether a preview or the live app asks, who said yes |
| Invite page (`/invites`) | Showing one schedule to whoever has its link, and sending their answer | Any other schedule, email addresses, whether an address has an account |
| Join page (`/join`) | Showing one schedule to whoever has its group link, and adding the person who signs in | Any other schedule, email addresses, players who have not said yes. For a team, also every name, unless the person is on it |
| WhatsApp (Meta) | Who writes to the app's number, and passing messages on in both directions | Who else plays, before the yes for that person. The app's accounts and email addresses |

## Use cases

### An agent pushes a branch, and Fred opens its preview

1. GitHub tells the preview build about the push.
2. Preview build runs the preview script with the name of the branch.
3. Preview script creates the branch's database in the preview databases if it is missing, applies the branch's migrations, and adds sample data to Fred's account.
4. Preview script deploys the app to the preview, with the address of that database.
5. Preview build puts the link on the pull request in GitHub.
6. Access asks Fred to sign in, then lets him through to the preview.
7. Preview asks Resend to send a sign-in code, and reads and writes only its own database.

Does not touch: Live app, Live database

```mermaid
sequenceDiagram
    participant G as GitHub
    participant B as Preview build
    participant S as Preview script
    participant D as Preview databases
    participant W as Preview
    participant A as Access
    actor F as Fred
    G->>B: push to a branch
    B->>S: run, with the branch name
    S->>D: create the database, apply migrations, add sample data
    S->>W: deploy, with that database's address
    B->>G: link on the pull request
    F->>A: open the link
    A->>W: let Fred through
    W->>D: read and write
```

### A migration in a branch fails

1. Preview build runs the preview script.
2. Preview script applies the branch's migrations to the branch's database, and one fails.
3. Preview script stops before the deploy. The preview keeps the last preview that worked.
4. Preview build shows the failure on the pull request in GitHub.

Does not touch: Access, Resend, Live app, Live database, the databases of other branches

```mermaid
sequenceDiagram
    participant B as Preview build
    participant S as Preview script
    participant D as Preview databases
    participant G as GitHub
    B->>S: run, with the branch name
    S->>D: apply migrations
    D-->>S: error
    S-->>B: stop, no deploy
    B->>G: failure on the pull request
```

### Fred merges, and the change goes live

1. GitHub lets Fred merge when the tests passed on a branch that is up to date with main. It adds the change to main, and deletes the branch.
2. GitHub tells the live build about the push.
3. Live build applies new migrations to the live database.
4. Live build deploys the live app.
5. Live build runs the preview script, which asks GitHub which branches exist and deletes the preview databases of all others. One that the server itself still uses after 30 seconds stays until the next merge.

Does not touch: Preview build, Access, Resend

```mermaid
sequenceDiagram
    actor F as Fred
    participant G as GitHub
    participant B as Live build
    participant L as Live database
    participant W as Live app
    participant S as Preview script
    participant D as Preview databases
    F->>G: merge, after the tests pass
    G->>B: push to main
    B->>L: apply migrations
    B->>W: deploy
    B->>S: run the cleanup
    S->>G: which branches exist?
    S->>D: delete the databases of the others
```

### A migration fails after a merge

1. Live build applies new migrations to the live database, and one fails. The live database takes back all of them.
2. Live build stops. The live app keeps the version that it had.
3. Live build shows the failure on the commit in GitHub.

Does not touch: Preview build, Preview script, Preview databases, Access, Resend

```mermaid
sequenceDiagram
    participant B as Live build
    participant L as Live database
    participant G as GitHub
    B->>L: apply migrations
    L-->>B: error, nothing changed
    B->>G: failure on the commit
```

### Fred invites a friend, who answers without an account

1. Live app checks that the schedule is Fred's, and the limits for emails.
2. Live app saves the friend as an invited player in the live database, with only the hash of the secret in the link.
3. Live app asks Resend to send the email, then saves that it went out.
4. The friend opens the link. The secret is after `#`, so the browser does not send it with the address. Invite page sends it to the live app, which finds the invitation by its hash.
5. The friend presses "I'm in". Invite page sends the answer, and live app saves it in the live database.

Does not touch: GitHub, Preview build, Live build, Preview script, Previews, Preview databases, Access

```mermaid
sequenceDiagram
    actor F as Fred
    actor G as Friend
    participant P as Invite page
    participant W as Live app
    participant L as Live database
    participant R as Resend
    F->>W: name and email address
    W->>L: check the limits, save the player and the hash
    W->>R: send the email
    W->>L: the email went out
    G->>P: open the link
    P->>W: secret
    W->>L: find by hash
    W-->>P: one schedule
    G->>P: I'm in
    P->>W: secret and answer
    W->>L: save the answer
```

### The email cannot be sent

1. Live app asks Resend to send the email, and it fails.
2. Live app writes the failure to its log, without the address.
3. Live app shows the player as "email not sent", with "Send again". That makes a new link, and the old one stops.

Does not touch: Invite page, GitHub, Previews, Access

```mermaid
sequenceDiagram
    actor F as Fred
    participant W as Live app
    participant R as Resend
    participant L as Live database
    W->>R: send the email
    R-->>W: error
    W-->>F: email not sent
    F->>W: Send again
    W->>L: new hash
    W->>R: send the email
```

### A player leaves a full game

1. Invite page sends "Can't make it" to the live app.
2. Live app saves the answer in the live database, and compares who had a place before and after. Two changes to one schedule take turns.
3. Live app asks Resend to send an email to the player who moved up. Someone who was invited gets one more link in it. Someone who joined with a group link gets the address of the session.
4. When the email fails, live app writes it to its log. The player keeps the place.

Does not touch: GitHub, Preview build, Live build, Preview script, Previews, Preview databases, Access

```mermaid
sequenceDiagram
    actor G as Player
    participant P as Invite page
    participant W as Live app
    participant L as Live database
    participant R as Resend
    G->>P: Can't make it
    P->>W: secret and answer
    W->>L: save it, see who moved up
    W->>L: one more link for that player
    W->>R: send the email
```

### Fred posts a link in a group, and someone new joins

1. Fred presses "Invite a group". Live app checks that the schedule is Fred's, and saves the hash of a new secret in the live database.
2. Someone opens the link from the chat. The secret is after `#`, so the browser does not send it with the address. Join page sends it to the live app, which finds the schedule by the hash.
3. The person presses "I'm in" and types a name and an address. Live app asks Resend to send a code.
4. The person types the code. Live app signs them in, and makes the account if it is new.
5. Join page sends the secret again. Live app checks that the link still works and that Fred has not removed this person, then saves them as confirmed in the live database. Two people who join take turns.

Does not touch: GitHub, Preview build, Live build, Preview script, Previews, Preview databases, Access, Invite page

```mermaid
sequenceDiagram
    actor F as Fred
    actor G as Someone in the group
    participant P as Join page
    participant W as Live app
    participant L as Live database
    participant R as Resend
    F->>W: Invite a group
    W->>L: save the hash of a new secret
    W-->>F: the link
    G->>P: open the link
    P->>W: secret
    W->>L: find by hash
    W-->>P: one schedule
    G->>P: I'm in, name and address
    P->>W: address
    W->>R: send the code
    G->>P: code
    P->>W: code, then the secret
    W->>L: sign in, check the link, save the player
```

### Someone new joins a session of a team

1. Join page sends the secret to the live app. The person is not on the team, so the live app answers with which places are taken, without names, and with the name of the team in place of Fred's.
2. The person joins as above. Live app saves them in line in the live database, as someone who waits for a yes.
3. When nobody else waits, live app asks Resend to send Fred an email. If it fails, live app writes that to its log, and the pages still show who waits.
4. Fred or the captain of the team presses "Show names". Live app checks that it is one of them, then saves the yes. The place in line does not change.
5. The page of the session now shows the names to that person. When the captain pressed "Add to the team", they also see them in the next session.

Does not touch: GitHub, Preview build, Live build, Preview script, Previews, Preview databases, Access, Invite page

```mermaid
sequenceDiagram
    actor G as Someone new
    participant P as Join page
    participant W as Live app
    participant L as Live database
    participant R as Resend
    actor F as Fred or the captain
    G->>P: I'm in
    P->>W: secret
    W->>L: on the team? no, so save as waiting
    W->>R: email to Fred
    F->>W: Yes
    W->>L: may this person say yes? then save it
    G->>W: open the session
    W-->>G: the names
```

### A player opens a session and answers

1. The player opens the page of the session. Live app checks that they are on it, or that they are the captain of its team, and reads it from the live database: the time, the court with its address and who booked it, and who plays.
2. For a guest of a team who waits for a yes, live app leaves out every name, also of the person who booked.
3. The player presses "I'm in". The page shows it at once, and live app saves it in the live database.
4. The player presses "Directions". The browser opens Google Maps with the name and the address of the court. Nothing about the player goes with it.

Does not touch: GitHub, Preview build, Live build, Preview script, Previews, Preview databases, Access, Invite page, Join page. Resend only gets a call when the answer gives someone else a place.

```mermaid
sequenceDiagram
    actor P as Player
    participant W as Live app
    participant L as Live database
    P->>W: open the session
    W->>L: may this person see it, and the names?
    W-->>P: when, where, who
    P->>W: I'm in
    W->>L: save the answer
```

### Someone answers on WhatsApp

1. Fred posts the link for WhatsApp in the group. It holds the same secret as the group link.
2. Someone opens it. WhatsApp shows the chat with the app's number, with the answer and the secret already typed, and the person presses send.
3. WhatsApp calls the live app. Live app checks the signature, and that it has not seen this message before.
4. Live app finds the schedule by the hash of the secret in the live database, and saves the person in line. When their number is not on the captain's list, they wait for a yes.
5. Live app answers through WhatsApp: the place in line, and the names only when no yes is missing.
6. For someone new, it goes on as in "Someone new joins a session of a team". After "Show names", live app sends the names through WhatsApp. When the person wrote more than 24 hours ago, WhatsApp refuses that, so live app sends nothing.

When step 4 fails, live app answers with an error, and WhatsApp calls again later.

Does not touch: GitHub, Preview build, Live build, Preview script, Previews, Preview databases, Access, Invite page, Join page

```mermaid
sequenceDiagram
    actor G as Someone in the group
    participant A as WhatsApp (Meta)
    participant W as Live app
    participant L as Live database
    actor F as Fred or the captain
    G->>A: I'm in, with the secret
    A->>W: who wrote, and what
    W->>W: check the signature
    W->>L: new message? known number? save the player
    W->>A: your place, without names when a yes is missing
    A-->>G: the answer
    F->>W: Show names
    W->>L: save it
    W->>A: the names
    A-->>G: the names
```

### A visitor sets up a first game

1. The visitor opens the start page. Live app sends it without a look at the live database. The picture on it runs only in the browser.
2. The visitor presses "Set up a game" and types an email address. Live app asks Resend to send a code.
3. The visitor types the code. Live app signs them in, and makes the account in the live database if it is new.
4. Live app opens the form for a new session. For an account without a name, it asks for the name first, then opens the form.

Does not touch: GitHub, Preview build, Live build, Preview script, Previews, Preview databases, Access, Invite page, Join page

```mermaid
sequenceDiagram
    actor V as Visitor
    participant W as Live app
    participant R as Resend
    participant L as Live database
    V->>W: open the start page
    V->>W: Set up a game, address
    W->>R: send the code
    V->>W: code
    W->>L: sign in, or make the account
    W-->>V: name, only for a new account
    V->>W: name
    W->>L: save it
    W-->>V: the form for a new session
```

### Fred books a court for a session that needs one

1. The calendar shows the session with a dotted outline. Fred presses "Add court" there, or "Add a court" on the page of the session, then gives the court and from when until when.
2. Live app checks that the session is Fred's and that the booking ends after it begins.
3. Live app saves the reservation and points the session to it, in one step, in the live database. The time of the session does not change.
4. The page of the session shows the court and its end. For everyone who plays, the calendar shows a solid outline.

Does not touch: GitHub, Preview build, Live build, Preview script, Previews, Preview databases, Access, Invite page. Resend only gets a call when the same change gives someone a place.

```mermaid
sequenceDiagram
    actor F as Fred
    participant W as Live app
    participant L as Live database
    F->>W: court, from, until
    W->>L: is it Fred's session?
    W->>L: save the reservation and the session together
    W-->>F: the session, with its court
```

## Last reviewed

2026-12-31, against `docs/superpowers/specs/2026-12-30-navigation-design.md` and `docs/superpowers/specs/2026-12-28-team-whatsapp-design.md`.
