---
name: check-ui
description: Look at a visible change in a real browser. Use after you change anything that a person can see, and before you say that it works.
---

# Check the page in a browser

## 1. Find the browser to use

Take the first that exists:

1. The `AGENT_BROWSER` variable: `echo "$AGENT_BROWSER"`
2. The `tool:` line in `~/.config/agent-browser.md`. Follow its `notes:` line too.
3. The default: `playwright-cli`

This is the person's own choice. Do not change it, and do not commit it. If their tool is not available, use `playwright-cli` and say so. If the machine has no browser at all, for example a cloud machine, do not install one. Say what you did not check, and look at the screenshots of the browser tests on GitHub: `gh run download <run> -n browser-tests`.

## 2. Open this checkout's address

Run `scripts/setup.sh` if you do not know the address. It prints one for each app. In a worktree, use the `<worktree>.localhost` name, because browsers share cookies between ports.

| Tool             | How                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `crest`          | Use the Crest browser tools. Open your own tab and leave the others alone.                                                              |
| `chrome`         | Use the Claude in Chrome tools. Open your own tab and leave the others alone.                                                           |
| `playwright-cli` | `npx @playwright/cli -s=<worktree> open <address>`, then `resize`, `snapshot` and `screenshot` with the same `-s`. Close it at the end. |

A browser extension needs its own steps. See the extension's part of `AGENTS.md`.

## 3. Look

1. Check at 1280 pixels wide, then at 390.
2. Try the change itself: click it, type in it, reload.
3. Check the empty, full and very long cases.
4. Read the browser console. Fix new errors.

Say what you checked, and in which browser.
