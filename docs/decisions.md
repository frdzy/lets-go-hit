# Decisions

One entry for each settled choice: a heading with the date and the choice, then the reason in a line or two.

## 2026-12-25: Move from RedwoodJS to TanStack Start on Cloudflare Workers

The choices are in [pull request 18](https://github.com/frdzy/lets-go-hit/pull/18), under "What the switch means".

## 2026-12-26: Connect to Neon without Hyperdrive for now

It is one part less to set up before going live. The cost is a new database connection for each request, about a second for a page that needs data. Hyperdrive is in the README under "Next".
