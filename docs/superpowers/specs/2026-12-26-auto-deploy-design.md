# Deploy the live app from main

Status: approved on 2026-12-26

## Why

The app moved from Netlify, which deployed each merge, to Cloudflare. A merge should put the change on letsgoplaytennis.app again, with no step on Fred's Mac.

## Goals

- A merge to main updates the live app and its database.
- A failed migration leaves the live app as it was.
- No key for Cloudflare, Neon or Resend is stored in GitHub.

## Not goals

- Undoing a migration automatically.
- A step where someone approves each release.

## Approaches

| Approach | For | Against |
| --- | --- | --- |
| **Cloudflare migrates and deploys (chosen)** | The connection exists already, for previews. Nothing to remember. | The build for main holds the login of the live database. |
| Cloudflare deploys, a person migrates | That login stays out of Cloudflare | Forgetting it once puts new code on an old database. |
| GitHub Actions deploys after the tests | It can wait for the tests | It needs a Cloudflare key in GitHub. |

## Design

1. **Command:** the production build runs `pnpm production:deploy`: migrations, then the deploy, then the cleanup of previews. Each step runs only when the one before it worked.
2. **Settings:** `DATABASE_URL_UNPOOLED` is a secret of the production build only. The Worker keeps its own secrets from one deploy to the next.
3. **Tests:** Cloudflare does not wait for GitHub. So GitHub requires the `check` job, on a branch that is up to date with main. What was tested is then what goes live. An admin can still bypass this.

## What can still go wrong

- **A migration harms live data.** Nobody watches it run, so review its SQL in the pull request.
- **The deploy fails after the migrations.** The old code then runs on the new tables, so each migration must work with the old code.
- **A bad package** in the build for main can read the login of the live database.
- **A change of domains** fails in the build, because its key has no permission for `Workers Routes`. Deploy such a change from a signed-in machine first.

## Done when

- A merge to main changes the live app without help.
- The build log holds no password.
- A pull request with a failed `check` cannot be merged without the admin bypass.

## Decisions the agent will make

None
