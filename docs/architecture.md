# Architecture

## Parts

| Part | Owns | Must never know |
| --- | --- | --- |
| GitHub | The code, pull requests, who can open one, the browser tests | Any key for Cloudflare, Neon or Resend |
| Preview build (Cloudflare Workers Builds) | Running the preview script for each push, and the link on the pull request | The login of the live database, the live session secret, a Neon API key |
| Preview script (`scripts/preview.ts`) | The database of one branch, the deploy of its preview, and removing databases of branches that are gone | Any database whose name does not start with `preview_` |
| Previews (of the Worker `lets-go-hit`) | One running copy of the app for each branch | The live database, the live session secret |
| Preview databases (a Neon branch) | One database for each git branch | Data of real people |
| Access (Cloudflare) | Who can open the previews | Accounts in the app |
| Live app (the Worker `lets-go-hit`) | letsgoplaytennis.app | Previews |
| Live database (a Neon branch) | Data of real people | Previews |
| Resend | Sending the sign-in codes | Whether a preview or the live app asks |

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

1. GitHub adds the change to main, and deletes the branch.
2. Preview build runs the preview script for main. It deploys nothing.
3. Preview script asks GitHub which branches exist, and deletes the preview databases of all others.
4. Fred, or an agent that he asks, applies the migrations to the live database.
5. Fred, or an agent that he asks, deploys the live app with `pnpm run deploy`.

Does not touch: Access, Resend

```mermaid
sequenceDiagram
    actor F as Fred
    participant G as GitHub
    participant B as Preview build
    participant S as Preview script
    participant D as Preview databases
    participant L as Live database
    participant W as Live app
    F->>G: merge
    G->>B: push to main
    B->>S: run, for main
    S->>G: which branches exist?
    S->>D: delete the databases of the others
    F->>L: apply migrations
    F->>W: deploy
```

## Last reviewed

2026-12-26, against `docs/superpowers/specs/2026-12-26-previews-design.md`.
