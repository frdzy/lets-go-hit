# lets-go-hit

App to help tennis players hit together. It is the app at [letsgoplaytennis.app](https://letsgoplaytennis.app).

You need Node (see `.node-version`), pnpm and, on a Mac, Homebrew.

```bash
scripts/setup.sh   # packages, Postgres, ports, .env.local, sample data
pnpm dev           # prints the address
pnpm check:ci      # everything that CI runs
```

Sign in as Empty, Olive, Gus or Large. Read `AGENTS.md` for the rest.

## Deploy

The app's address is [letsgoplaytennis.app](https://letsgoplaytennis.app). It runs on Cloudflare Workers, with its database on Neon and its email through Resend.

1. Sign in to Cloudflare: `pnpm exec cf auth login`
2. If there are new migrations, apply them first: `DATABASE_URL_UNPOOLED='<direct address>' pnpm db:migrate:production`. Try them on a copy of the database before that.
3. Deploy: `pnpm run deploy`

To set or change a secret, add `--secrets-file <file>.json` to the deploy. Keep the file outside this folder, and delete it after. Use JSON, not the `.env` format: there, the local values in `.env.local` win over the file.

| Secret | Value |
| --- | --- |
| `DATABASE_URL` | The pooled address from Neon. Its host has `-pooler` in it. |
| `SESSION_SECRET` | At least 32 random characters |
| `RESEND_API_KEY` | A key that can send from `invites.letsgoplaytennis.app` |

Resend must show the sender's domain as verified, or nobody gets a sign-in code. For another sender, set `EMAIL_FROM` in the shell before the deploy.

## Go live

Until these steps are done, letsgoplaytennis.app shows the RedwoodJS app on Netlify, and this app has a temporary address: [lets-go-hit.fuzzyflare.workers.dev](https://lets-go-hit.fuzzyflare.workers.dev). Both use the same database. `netlify.toml` stops new builds there, so a merge does not replace it.

1. Move the domain's DNS from Porkbun to Cloudflare with the same records. The site stays on Netlify. Keep the three `invites` records as "DNS only", or email stops.
2. Point `letsgoplaytennis.app` and `www` to the Worker, with `domains` in `cloudflare.config.ts`. Delete their Netlify records first.
3. Sign in at letsgoplaytennis.app. To go back, remove the two names from the Worker and add the Netlify records again.

Then remove `netlify.toml`, the old columns in `"User"` and the table `"UserCredential"`.

## Next

- [ ] Put Hyperdrive between the Worker and Postgres. It keeps connections open, so a request does not wait for a new one. Create it with the direct address, and use its binding in `db/client.ts` in place of `DATABASE_URL`.
- [ ] Invite a player by email
- [ ] "Attach" feature to search for a reservation
