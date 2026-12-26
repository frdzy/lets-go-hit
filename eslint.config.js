import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "**/node_modules/",
    "**/dist/",
    "**/.output/",
    "**/.wxt/",
    "**/.astro/",
    "**/.cloudflare/",
    "**/.tanstack/",
    "**/routeTree.gen.ts",
    "**/test-results/",
    "**/playwright-report/",
    // Worktrees live inside the repo. Their files belong to another branch.
    ".claude/worktrees/",
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  { files: ["**/*.tsx"], ...reactHooks.configs.flat.recommended },
  {
    rules: {
      // TypeScript already reports unknown names, and it knows the browser's and Node's.
      "no-undef": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
);
