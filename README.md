# Got a Court

App to help tennis players hit together. It is the app at [gotacourt.com](https://gotacourt.com).

You need Node (see `.node-version`), pnpm and, on a Mac, Homebrew.

```bash
scripts/setup.sh   # packages, Postgres, ports, .env.local, sample data
pnpm dev           # prints the address
pnpm check:ci      # everything that CI runs
```

Sign in as Empty, Olive, Gus or Large. Read `AGENTS.md` for the rest.

## Deploy

The app's address is [gotacourt.com](https://gotacourt.com). It runs on Cloudflare Workers, with its database on Neon and its email through Resend.

Each merge to main goes live. GitHub tells Cloudflare about the push, and Cloudflare runs `pnpm production:deploy`:

1. Apply new migrations to the live database. If one fails, nothing is deployed and the version that is live stays.
2. Deploy the app.
3. Delete the databases of previews whose branch is gone. One that Neon itself still uses stays until the next merge. If only this step fails, the build is red but the new version is live.

Cloudflare does not wait for the tests on GitHub. So GitHub lets a pull request merge only when its `check` job passes and the branch is up to date with main.

The build settings are in Cloudflare, under Workers & Pages > lets-go-hit > Settings > Builds. The production ones hold `DATABASE_URL_UNPOOLED`, the direct address from Neon, without `-pooler` in its host. Never add it to the preview ones.

- **To undo a release**, revert its pull request. This does not undo a migration.
- **To stop these deploys**, set the production deploy command to `pnpm preview:cleanup`.
- **To deploy from your own machine**, sign in with `pnpm exec cf auth login`, then run `pnpm run deploy`. It does not apply migrations: `DATABASE_URL_UNPOOLED='<direct address>' pnpm db:migrate:production` does.
- **To change the address**, change `domains` in `cloudflare.config.ts`. Each deploy gives the app exactly these names, so one that you add by hand in Cloudflare is gone after the next merge. If the build may not add a name, deploy from your own machine.

To set or change a secret, deploy from your own machine and add `--secrets-file <file>.json`. Keep the file outside this folder, and delete it after. Use JSON, not the `.env` format: there, the local values in `.env.local` win over the file.

| Secret | Value |
| --- | --- |
| `DATABASE_URL` | The pooled address from Neon. Its host has `-pooler` in it. |
| `SESSION_SECRET` | At least 32 random characters |
| `RESEND_API_KEY` | A key that can send from `invites.gotacourt.com` |

Resend must show the sender's domain as verified, or nobody gets a sign-in code. In Cloudflare's DNS, keep the `invites` records as "DNS only", or email stops. For another sender, change the default of `EMAIL_FROM` in `cloudflare.config.ts`. A key at Resend can be limited to one domain, so check the live key and the one for previews (`PREVIEW_RESEND_API_KEY`) too.

## Previews

Each push to a branch builds a preview, and Cloudflare puts its link on the pull request. Only Fred can open it. Sign in there with a code by email.

- Each branch has its own database, on a Neon branch that holds only previews. `scripts/preview.ts` makes it, applies the migrations and adds sample data to the account of `PREVIEW_EMAIL`.
- A push to main deletes the databases of branches that are gone.
- The settings are in Cloudflare, in the same place as the live ones, but separate from them.
- In Neon, never use "Reset from parent" on the branch for previews. It brings back the live data.

### Test invites on a preview

A preview sends real emails to any address, but Cloudflare Access lets only Fred open the links in them. So invite a second address of your own. Gmail delivers mail for `you+test@gmail.com` to `you@gmail.com`, and the app sees another person.

1. Open the preview, sign in, and create a session for singles.
2. Tap "Add confirmed name" and add anyone, so that the court is full.
3. Tap "Invite a friend" and use your address with `+test` before the `@`.
4. Open the link in the email with the same browser. In another one, the sign-in of Access can drop the part after `#`, and the link then seems not to work. Tap "Join the waitlist".
5. On the session, remove the name from step 2. The email about your new place arrives.

To try the link for a group: press "Invite" on a session, then "Share a link with a group", and copy the link. Then sign out, open the link in the same browser, and join with your `+test` address.

To try a team: open "Teams", make one, and make a session from its page. Join with the link as your `+test` address. The email that says who waits comes to your own address.

To see what was sent, open the preview's logs in Cloudflare, under Workers & Pages > lets-go-hit > Previews > the branch > Observability. Search for `invite.sent`, `invite.failed`, `moved_up.sent`, `moved_up.failed`, `waits.sent` or `waits.failed`. The logs hold no addresses. Resend shows if an email arrived.

## WhatsApp

People can answer a team's invite in a chat with the app's own number. It is off until the settings below are there, on your machine and in the live app.

| Setting | Where it comes from |
| --- | --- |
| `WHATSAPP_NUMBER` | The number that people write to, with the country code |
| `WHATSAPP_NUMBER_ID` | Meta's app dashboard, WhatsApp > API setup, "Phone number ID" |
| `WHATSAPP_ACCESS_TOKEN` | The same page. That one stops after a day. For the live app, make one for a system user. |
| `WHATSAPP_APP_SECRET` | Meta's app dashboard, App settings > Basic |
| `WHATSAPP_VERIFY_TOKEN` | Make up a long one. You type it once at Meta. |

### Try it on your machine

A preview cannot get messages, because only Fred can open it. So use Meta's free test number, which writes only to phones that you add there. You need `cloudflared` for the tunnel.

1. Put the five settings in `.env.local`, then run `pnpm dev`.
2. Run `pnpm dev:whatsapp` in a second terminal, and the command that it prints in a third. The tunnel reaches only `/api/whatsapp`, not the rest of the app.
3. At Meta, under WhatsApp > Configuration, type the tunnel's address with `/api/whatsapp` after it, and the verify token. Then subscribe to `messages`.
4. In the app, make a team and a session for it, press "Invite", then "Share a link with a group", and open the WhatsApp link on your phone.
5. You are new, so the answer holds no names. Press "Show names" in the app, and the names arrive.

Stop the tunnel after the test, and take the settings out of `.env.local` before you deploy from your own machine.

To find a problem, look in the logs for `whatsapp.wrong_signature`, `whatsapp.failed` or `whatsapp.not_delivered`, with Meta's error code.

### Turn it on in the live app

1. At Meta: a business account, a number that is not on WhatsApp now, and a display name that Meta accepts.
2. Set the three secrets (token, app secret, verify token) with `--secrets-file`, as above, with `WHATSAPP_NUMBER` and `WHATSAPP_NUMBER_ID` in front of the command. A deploy fails when the number is there and a secret is not.
3. Add `WHATSAPP_NUMBER` and `WHATSAPP_NUMBER_ID` to the production settings of the build. Without them, the next merge turns WhatsApp off.
4. At Meta, type `https://gotacourt.com/api/whatsapp` and the verify token.

## Next

- [ ] Put Hyperdrive between the Worker and Postgres. It keeps connections open, so a request does not wait for a new one. Create it with the direct address, and use its binding in `db/client.ts` in place of `DATABASE_URL`.
- [ ] Limit the key of the Cloudflare build to one Worker, once Workers Builds takes such a key. Today the key can change every Worker in the account, with the live app, and code in any branch of this repository can use it. Only a separate Cloudflare account would prevent that, and it is too much work for what it protects now. So we accept this risk: only collaborators can push, and there are no real users yet. Decide again when either changes.
- [ ] Give a team one link to its next sessions, with who is in, to pin in its chat. Then add "Team practice" to the start page. See the [design](docs/superpowers/specs/2026-12-30-navigation-design.md), also for three smaller ideas.
- [ ] Show a card with the time and the court when a group link is posted in a chat. It needs a public ID in the link, with the secret still after `#`. See the [design](docs/superpowers/specs/2026-12-27-group-link-design.md).
- [ ] Delete a team, or give it another captain. First decide who may see the names in its sessions after that.
- [ ] Tell someone new about the yes or the no to them. Today they see it only when they look.
- [ ] Write to people on WhatsApp more than 24 hours after their last message. It needs a template that Meta accepts.
- [ ] One player for someone who uses both email and WhatsApp. The captain's yes could say who on the list it is.
- [ ] Tell the players when a session moves or is deleted. Today they see it only when they look.
- [ ] Invite by phone. The button only shows "coming soon". To count who wants it, look for `invite.phone_wanted` in the logs.
