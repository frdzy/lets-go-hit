# Previews of pull requests

Status: approved on 2026-12-26

## Why

Cloud agents open pull requests from machines that Fred cannot reach. Fred wants to open each change on a real address, also on a phone, before he merges it. The repository is public, so a preview must not give strangers a way in.

## Goals

- Every pull request from this repository gets a link that works, with no step on Fred's Mac.
- A preview never reads or changes production data.
- Only Fred can open a preview.
- No key for Cloudflare, Neon or Resend is stored in GitHub.

## Not goals

- Agents do not test on previews. On their own machine they run `scripts/setup.sh`, a local Postgres, and the unit and database tests. Cloud agents don't have guaranteed access to a browser, so steps that need one are best-effort there. Use a browser if the machine offers one, do not install one, and say what was not checked. The browser tests on GitHub are the gate.
- Previews have no sample sign-in. Fred signs in with a code by email.
- Merging does not deploy production.

## Approaches

| Approach | For | Against |
| --- | --- | --- |
| **Cloudflare builds each branch (chosen)** | The key stays in Cloudflare. It posts the link on the pull request. Little to maintain. | A push to main always starts a production build too. |
| GitHub Actions builds each pull request | Full control of each step | The key is in GitHub, and a branch can change the workflow and read it. |
| A command that someone runs for one pull request | Least setup | Cloud agents have no Cloudflare sign-in, so Fred must run it. |

## Design

1. **Who can open pull requests:** "Collaborators only" in the GitHub settings. Secret scanning and push protection are on.
2. **Build:** the Worker `lets-go-hit` is connected to the repository, with Cloudflare Workers Builds. The preview command is a script in this repository. It prepares the database of the branch, then runs `cf previews deploy` with `DEV_SIGN_IN=false`.
3. **Address:** `previewUrls: true` in `cloudflare.config.ts`, which needs one deploy of the live app. Each preview is at `<branch>-lets-go-hit.fuzzyflare.workers.dev`. Each version of the live app also gets its own address, on the live database.
4. **Access:** Cloudflare Access covers previews only and lets in only Fred. It is on before a preview has an address.
5. **Database:** one Neon branch for all previews, in the same project as production. It holds one database for each git branch, such as `preview_instant_feedback_1a2b`. Its login has its own password. The script creates the database if it is missing, applies the migrations, and adds sample schedules, reservations and courts to the account of the address in `PREVIEW_EMAIL`, a setting of the build. Two pull requests can build at the same time.
6. **Secrets:** the build in Cloudflare holds the login of the preview branch, a session secret and a Resend key. The first two are not the ones from production. The build never holds a Neon API key, because the narrowest one covers the whole project, with production. The script gives each preview the address of its own database.
7. **Production:** a merge never deploys the live app. A push to main starts a build too, but its command only deletes the databases of git branches that are gone. Cloudflare's default command would deploy, so it must be replaced. Fred, or an agent that he asks, applies migrations and then runs `pnpm run deploy`, as in the README.

## What can still go wrong

- **An agent's own branch does harm.** The pull request limit does not stop this, because the branch counts as Fred's. The build runs code from the branch and holds a Cloudflare key. A key that can deploy a preview can also deploy the live app, and new code there could read the live settings. Fred accepts this for now. The key gets the fewest permissions that work, and the README has a step to look at this again.
- **One preview reads the database of another.** They share a login. All of it is made-up data.
- **Busy previews can stop the live app.** The free plan gives the whole project 100 compute hours a month. When they are used up, Neon stops the project, with production, until the next month. An unused database branch goes to sleep and costs nothing, so nothing may call a preview on a schedule. If the hours run low, move previews to their own free project: only the login in Cloudflare changes.
- **The preview branch is full.** The free plan stops writes at 1 GB for each branch. An empty database takes about 8 MB, so each push to main deletes old ones. Production has its own 1 GB.
- **"Reset from parent" in Neon** on the preview branch could bring back production's data and password. Do not use it there.
- **The Resend key** is the same as in production, so a preview can use up its limit. A second key makes it possible to turn off only previews.

## Why previews have their own login

A preview runs code before anyone has reviewed it. A bad package in an agent's pull request can read the preview's settings and send them away. The limit on who can open pull requests does not stop that, and neither does Access. With its own password, the stolen login opens only the preview branch.

A Neon branch for each pull request would need a Neon API key in the build, and the free plan allows 10 branches. It is worth it only if previews must start with a copy of existing data.

## What we checked

- **The key of the build** has `Workers: Edit` for the account, `Account Settings: Read`, `User Details: Read` and `Memberships: Read`. That is as narrow as Workers Builds allows today: it takes only keys of a person, and those cover every Worker in the account. No key can deploy a preview and not the live app.
- **Forks** do not start a build. The Cloudflare docs do not say so, but a pull request in one of Cloudflare's own repositories does, and the Cloudflare app is installed only for this repository.
- **The login of the preview branch** fails on production.
- **Access** guards the previews and the addresses of single versions of the live app.
- **The build log** holds no password and no key.

## Done when

- A new pull request gets a link without help, and Fred can sign in there on his phone.
- Someone who is not signed in to Access sees only its sign-in page.
- A record made in a preview is in its own database, and not in production or another preview.
- A pull request with a migration works without a step by hand.
- A merge to main does not change the live app.
- A cloud agent has run `scripts/setup.sh`, `pnpm check:unit`, `pnpm db:check` and `pnpm test:db` on its own machine. Done on 2026-12-26, in the session of #23.
- The browser tests on GitHub pass without a retry, because they are the gate for cloud agents.

## Smaller choices

- A migration that changes after it ran in a preview: the script deletes that preview's database and starts again with a new one. The records that Fred made there are lost.
- Old databases go away on each push to main, for each git branch that no longer exists. GitHub deletes a branch when its pull request is merged. The branch of a closed pull request stays until someone deletes it, and so does its database. If GitHub does not answer, nothing is deleted.
- Every push to a branch starts a build, except when it changes only files in `docs/`. The free plan runs one build at a time.
- Sample data goes only into a database that has no people yet.
