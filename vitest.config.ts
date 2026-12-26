import { configDefaults, defineConfig } from "vitest/config";
import { loadEnv } from "./lib/load-env.ts";

loadEnv();
// Worktrees live inside the repo. Without this, Vitest also runs their tests.
const exclude = [...configDefaults.exclude, ".claude/worktrees/**", "tests/e2e/**"];

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["**/*.test.ts"], exclude: [...exclude, "**/*.db.test.ts"] } },
      { test: { name: "db", include: ["**/*.db.test.ts"], exclude, globalSetup: "./tests/db-setup.ts" } },
    ],
  },
});
