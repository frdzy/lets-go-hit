---
name: run-e2e
description: Run, write or debug the Playwright browser tests. Use for test:e2e, a failing browser test, or a new user flow that needs one.
---

# Browser tests

- Run all: `pnpm test:e2e`
- Run one: `pnpm test:e2e tests/e2e/<file> -g "<part of its name>"`
- Look at a failure: `pnpm exec playwright show-trace test-results/<folder>/trace.zip`
- If the browser is missing on a person's computer: `pnpm exec playwright install chromium`. On a cloud machine, do not install one. GitHub runs these tests on each pull request.

In a monorepo, run these in the app's folder.

The tests build the app and use their own port, and their own database if the app has one. You can keep `pnpm dev` open, and other worktrees can run their tests at the same time.

When you write a test:

- Find elements by role and label, as a person would. Do not use CSS classes.
- Wait for something visible. Never wait for a fixed time.
- Tests run at the same time on one database. Give each test its own data.
- Cover a flow, not a detail. Put details in unit tests.

If a test fails only sometimes, find the cause. Do not add retries, and do not skip it.
