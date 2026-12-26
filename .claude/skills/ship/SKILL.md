---
name: ship
description: Send finished work as a pull request. Use when the change is done and the person wants it pushed, reviewed or merged.
---

# Send finished work

1. **Check the branch.** `git branch --show-current` must not be main. Commit all your work.
2. **Rebase.** `git fetch origin main && git rebase origin/main`
3. **Fix a migration number that is taken** (only with a database). If the rebase stops in `drizzle/`, main has a migration with your number. Keep main's files and make yours again:
   ```bash
   git checkout --ours drizzle        # in a rebase, "ours" is main
   git rm -f --ignore-unmatch drizzle/<your migration>.sql
   git add drizzle && git rebase --continue
   pnpm db:generate && pnpm db:reset
   ```
   If you wrote SQL by hand in the old file, copy it to the new one. Then commit.
4. **Run the gate.** `pnpm check:ci`. Fix what fails. Do not push before it passes. On a machine without a browser, run `pnpm check:quick`, push, and wait for the browser tests on GitHub.
5. **Push.** `git push --force-with-lease -u origin HEAD`
6. **Open the pull request** with `gh pr create`. Say what changes for a person who uses the app, then how. Add a screenshot for a visible change.

Do not merge. The person does that, with "Squash and merge".

If another agent or person uses this branch, do not rebase it. Ask first.
