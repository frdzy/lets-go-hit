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
4. Create a Hyperdrive configuration in Cloudflare with the same direct address, and keep its id.
5. Deploy: `HYPERDRIVE_ID=<id> pnpm run deploy`
6. Set two secrets on the Worker: `SESSION_SECRET`, at least 32 random characters, and `RESEND_API_KEY`. The email comes from `invites.letsgoplaytennis.app`. Set `EMAIL_FROM` before the deploy for another address.
7. Sign in at the Worker's own address and look at your schedules.
8. Point letsgoplaytennis.app to the Worker. To go back, point it to Netlify again. The old app still works with this database.

Then remove `netlify.toml`, the old columns in `"User"` and the table `"UserCredential"`.

## Next

- [ ] Invite a player by email
- [ ] "Attach" feature to search for a reservation
