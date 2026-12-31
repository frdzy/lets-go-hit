# lets-go-hit

## Start
Run `scripts/setup.sh` first in every new checkout or worktree. It installs packages, picks free ports and writes `.env.local`. It is safe to run again.

Then `pnpm dev` starts the app at the address that setup printed.

## Checks
| Command | When |
| --- | --- |
| `pnpm check:unit` | After each change. Takes seconds. |
| `pnpm check:ci` | Before you push. Runs everything that CI runs. |
| `pnpm check:quick` | Before you push, on a machine without a browser. Then wait for CI. |
| `pnpm format` | When the format check fails. |

Run the type check and the build one after the other. They write to the same folders.

## Branches
- One branch per worktree. Never commit on main.
- To update a branch, rebase it on origin/main. Never merge main into it.
- After a rebase, push with --force-with-lease, and only to your own branch.
- Do not rebase a branch that another agent or person is using.
- Pull requests are squashed: one commit on main for each pull request.

Use the `ship` skill to send finished work.

## Parallel work
- Make a worktree in `.claude/worktrees/`, then run its own `scripts/setup.sh`.
- Do not copy `.env.local` to another worktree. Setup writes one for each.
- Remove a worktree with `scripts/worktree-remove.sh <path>`. It deletes the worktree's databases too.

## Browser
- After a visible change, use the `check-ui` skill. Tell your subagents to do the same.
- Browser tests are the gate. See the `run-e2e` skill.
- A cloud agent may have no browser. Use one if the machine offers it, do not install one, and say what you did not check. GitHub runs the browser tests on each pull request and keeps a screenshot of the end of each test: `gh run download <run> -n browser-tests`.
- Previews on Cloudflare are for the person. Do not try to open one.

## Code
- Use pnpm, never npm or yarn.
- Write TypeScript. Do not use `any` or turn off a rule to make a check pass.
- Import local files with their extension, such as `./notes.ts`.
- Secrets go in `.env.local` only. `.env.example` is committed, so it holds none.

## Plans
- When a design changes how something works, start it with the simplest before and after flow. Use one short line for each step, with the same steps side by side. Mark each open choice at its step, with your pick. The person reviews it before any code.

## Look
- No gray explanation text.
- Add a tooltip only for something advanced that people cannot guess.
- One look for each meaning, see `src/components/ui.tsx`. Black or with a border: it does something. Underlined: it opens another page, or what the person can do about a player. Tinted green: the page that is open now, the choice that is on, or today. A session is always the small court, without words on it, see `src/components/small-court.tsx`. The days of the calendar are the exception, see `src/components/weeks.tsx`.
- All pages are in `src/components/main-nav.tsx`: a bar on the left from 1024 pixels, a menu on a smaller screen. The page of a session has only its way back at the top of a phone.
- The app is called "Got a Court". Its logo is the small court in a chat bubble, see `public/logo.svg`. Without the bubble, the small court is a session.

## Web app
TanStack Start on Cloudflare Workers, with React, Tailwind and Drizzle.

TanStack ships guides for agents that match the installed version. Read the one for your task in `node_modules/@tanstack/react-start/skills/` or `node_modules/@tanstack/react-router/skills/`.

| Folder | Holds |
| --- | --- |
| `src/routes/` | Pages. The file name is the address. |
| `src/components/` | Parts that several pages use |
| `src/server/*.functions.ts` | Server functions: code that a page calls and that runs on the server |
| `db/` | Schema, queries, sample data |
| `drizzle/` | Generated migrations. Never edit one that is on main. |
| `lib/` | Settings, sign-in, email, who has a place, the days of the calendar |

People see "session" on every page. The code, the tables and the addresses say "schedule" for the same thing.

### Settings
- The app reads settings only through `lib/env.ts`.
- To add one: `cloudflare.config.ts`, `lib/env-schema.ts`, then `.env.example` if it is not a secret. A Worker cannot see a value that `cloudflare.config.ts` does not list.

### Pages and server functions
- A page's `loader` also runs in the browser. Read the database, a setting or a secret only inside a server function's `handler`.
- The browser gets everything that a server function returns, also what the page does not show. Return only the fields that the page needs.
- Every server function that reads or changes a person's data must call `requireUser` first. Anyone can call one without the page.
- Send forms with `src/components/action-form.tsx`. It adds the time zone to a date, because the server does not know it.
- Each click shows something at once, because an answer can take a second. Use `SubmitButton` in a form. It shows a spinner and takes no second click.
- Give `ActionForm` an `instant` change when it is safe to take back, such as a delete or a confirm. Never for something that the person typed: a refusal would lose it. A page that shows the record reads the change with `useChanges`.
- Show a time with `src/components/time.tsx`, so people see it in their own time zone.
- For a record that is missing or not the person's, answer with `found()` from `src/server/form.ts`. The page then says "Page not found" in both cases.
- `src/start.ts` refuses calls from other sites and hides error messages from the browser. Keep both.
- `src/routeTree.gen.ts` is generated by `pnpm dev` and `pnpm build`. Commit it, and do not edit it.

### Database
- This checkout has three local databases: dev, test and e2e. `pnpm dev` updates the first one.
- To change a table: edit `db/schema.ts`, run `pnpm db:generate --name <what-changes>`, and read the SQL.
- `pnpm db:reset` starts again with sample data. `pnpm db:status` lists databases and leftovers.
- Put queries in `db/queries.ts` and take `db` first, so a test can pass a transaction. Name the test `*.db.test.ts`.
- Every query for a person's data must also match their user id. The rules are at the top of `db/queries.ts`. Test a new query with the owner, a player and someone who does not take part.
- The first tables come from the RedwoodJS app and keep its names. `db/existing-data.db.test.ts` checks that its data survives the migrations.
- A merge to main changes production: Cloudflare runs `pnpm production:deploy`, which applies the migrations and then deploys. All other database commands, except those for previews, refuse a database on another machine.
- The live app keeps running the old code while a migration runs, and also when the deploy after it fails. So each migration must work with the old code too.
- A new column that code needs goes live before that code. Remove a column only after no code uses it.

### Sign-in
- The sample users work only on localhost and only with `DEV_SIGN_IN=true`. Keep both checks.
- People sign in with a code by email. Better Auth makes and checks the code and the session, see `lib/create-auth.ts`.
- An address without a common ending gets a warning in the page first, see `lib/email-ending.ts`. For any address the page then says the same, also when it is mistyped, because a new address makes a new account.
- Only two of its calls answer to the browser. Add a path to `isOpenPath` before you use another one.
- People on WhatsApp have no account. Meta says who writes, so `src/server/whatsapp-webhook.server.ts` must check its signature before it reads anything.
- Resend sends the email. Without `RESEND_API_KEY`, `pnpm dev` prints the code. The browser tests use `tests/e2e/mailbox.ts`.

<!-- microkitch:begin -->

## How we work

Stage: MVP, single user

### Planning
- If `docs/handoff.md` exists, read it first and follow it. Delete it when its last step is done. If you stop partway, rewrite it for the next session.
- When the person says "checkpoint", or a discussion settles: update `docs/discovery.md`, add settled choices to `docs/decisions.md`, then propose a commit.
- Keep the person's own words for problems and intent. Mark your proposals as proposals until the person accepts them.
- After the person approves a design, run the `architecture-review` skill before you write a plan. This rule wins over a skill that says to go straight to the plan.

### Logs
- Use `lib/log.ts`: `log.info("reservation.created", { reservationId })`, `log.error("mail.failed", error)`, and `timed("mail.send", () => send())` for a call to a vendor.
- Log what a person did and what failed: sign-in, each change of data, each call to a vendor, each background job.
- Never log an email address, a name, a sign-in code, a token or the content of a form. The logger removes some of them, but only as a second guard.
- To find a problem, read the logs before you add new output. With `pnpm dev` on, `POST` SQL to the dev server:
  `curl -s <address>/cdn-cgi/local/explorer/api/local/observability/query -H "content-type: application/json" -d '{"sql": "SELECT message FROM logs ORDER BY ts_ms DESC LIMIT 20"}'`
- All events of one request have the same `requestId`. A person sees the same data at `/cdn-cgi/local/explorer`.

<!-- microkitch:end -->
