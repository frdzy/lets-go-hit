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

Resend must show the sender's domain as verified, or nobody gets a sign-in code. In Cloudflare's DNS, keep the `invites` records as "DNS only", or email stops. For another sender, set `EMAIL_FROM` in the shell before the deploy.

## Previews

Each push to a branch builds a preview, and Cloudflare puts its link on the pull request. Only Fred can open it. Sign in there with a code by email.

- Each branch has its own database, on a Neon branch that holds only previews. `scripts/preview.ts` makes it, applies the migrations and adds sample data to the account of `PREVIEW_EMAIL`.
- A push to main deletes the databases of branches that are gone. It never deploys the live app.
- The settings are in Cloudflare, under Workers & Pages > lets-go-hit > Settings > Builds. They are not the live ones.
- In Neon, never use "Reset from parent" on the branch for previews. It brings back the live data.

## Next

- [ ] Remove what is left of the RedwoodJS app in the database: the old columns in `"User"` and the table `"UserCredential"`.
- [ ] Put Hyperdrive between the Worker and Postgres. It keeps connections open, so a request does not wait for a new one. Create it with the direct address, and use its binding in `db/client.ts` in place of `DATABASE_URL`.
- [ ] Limit the key of the Cloudflare build to one Worker, once Workers Builds takes such a key. Today the key can change every Worker in the account, with the live app, and code in any branch of this repository can use it. Only a separate Cloudflare account would prevent that, and it is too much work for what it protects now. So we accept this risk: only collaborators can push, and there are no real users yet. Decide again when either changes.
- [ ] Invite a player by email
- [ ] "Attach" feature to search for a reservation
