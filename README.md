# lets-go-hit

App to help tennis players hit together. It is the app at [letsgoplaytennis.app](https://letsgoplaytennis.app).

You need Node (see `.node-version`), pnpm and, on a Mac, Homebrew.

```bash
scripts/setup.sh   # packages, Postgres, ports, .env.local, sample data
pnpm dev           # prints the address
pnpm check:ci      # everything that CI runs
```

Sign in as Empty, Olive, Gus or Large. Read `AGENTS.md` for the rest.

## Go live

The RedwoodJS app stays live on Netlify until these steps are done. `netlify.toml` stops new builds there, so a merge does not replace it.

1. Make a copy of the live database and try step 2 on the copy first.
2. Apply the migrations: `DATABASE_URL_UNPOOLED='<direct address>' pnpm db:migrate:production`. They keep every row and add the tables for sign-in. They also change email addresses to small letters.
3. Look for accounts that sign-in cannot reach, because another account has the same address with other letters: `select id, email from "User" where email <> lower(email);`
4. Write the secrets to a JSON file outside this folder:
   - `DATABASE_URL`: the pooled address from Neon. Its host has `-pooler` in it.
   - `SESSION_SECRET`: at least 32 random characters.
   - `RESEND_API_KEY`: the email comes from `invites.letsgoplaytennis.app`. Set `EMAIL_FROM` in the shell before the deploy for another address.
5. Sign in with `pnpm exec cf auth login`, then deploy: `pnpm run deploy --secrets-file <file>.json`. Use JSON, not the `.env` format: there, the local values in `.env.local` win over the file.
6. Delete the JSON file.
7. Sign in at the Worker's own address and look at your schedules.
8. Add letsgoplaytennis.app to Cloudflare with all its DNS records, also those for `www` and Resend. Change the nameservers at Porkbun, then point the domain to the Worker. To go back, point it to Netlify again. The old app still works with this database.

Then remove `netlify.toml`, the old columns in `"User"` and the table `"UserCredential"`.

## Next

- [ ] Put Hyperdrive between the Worker and Postgres. It keeps connections open, so a request does not wait for a new one. Create it with the direct address, and use its binding in `db/client.ts` in place of `DATABASE_URL`.
- [ ] Invite a player by email
- [ ] "Attach" feature to search for a reservation
