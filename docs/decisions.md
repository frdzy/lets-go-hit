# Decisions

One entry for each settled choice: a heading with the date and the choice, then the reason in a line or two.

## 2026-12-25: Move from RedwoodJS to TanStack Start on Cloudflare Workers

The choices are in [pull request 18](https://github.com/frdzy/lets-go-hit/pull/18), under "What the switch means".

## 2026-12-26: Connect to Neon without Hyperdrive for now

It is one part less to set up before going live. The cost is a new database connection for each request, about a second for a page that needs data. Hyperdrive is in the README under "Next".

## 2026-12-26: A merge to main deploys the live app, with its migrations

Cloudflare does it, so no key is in GitHub. Migrations run by themselves, because one forgotten step would put new code on an old database. The cost: the build for main holds the login of the live database. See [the design](superpowers/specs/2026-12-26-auto-deploy-design.md).

## 2026-12-26: An invited person answers from the link in the email, without an account

One press is less to ask of a friend than a second email with a code. The cost: someone who gets the email forwarded can answer for them. See [the design](superpowers/specs/2026-12-26-invites-design.md).

## 2026-12-26: The first to say yes get the places

A session is singles, doubles or either. Whoever says yes after that waits, and moves up when someone leaves. Nobody sets the waitlist by hand.
