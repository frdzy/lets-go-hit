import { bindings, defineConfig, defineWorker } from "cf/config";
import { loadEnv } from "./lib/load-env.ts";
import pkg from "./package.json" with { type: "json" };

loadEnv();

export default defineConfig({
  worker: defineWorker({
    // A Worker name can hold only letters, digits and hyphens.
    name: pkg.name.replace(/^@/, "").replace(/[^a-zA-Z0-9]+/g, "-"),
    entrypoint: "@tanstack/react-start/server-entry",
    compatibilityDate: "2026-12-22",
    // Keeps the logs of the deployed app. The part of an address after ? is left out.
    observability: { redactQueryString: true, logs: { enabled: true } },
    // The app sees only the values listed here. lib/env.ts checks them.
    env: {
      HYPERDRIVE: bindings.hyperdrive({
        // Not a secret. Create it once with: pnpm cf hyperdrive create
        id: process.env.HYPERDRIVE_ID ?? "00000000000000000000000000000000",
        dev: { connectionString: process.env.DATABASE_URL ?? "postgres://run:setup@127.0.0.1:5432/first" },
      }),
      SESSION_SECRET: bindings.secret(),
      DEV_SIGN_IN: bindings.text(process.env.DEV_SIGN_IN ?? "false"),
      RESEND_API_KEY: bindings.secret(),
      RESEND_URL: bindings.text(process.env.RESEND_URL ?? "https://api.resend.com/emails"),
      EMAIL_FROM: bindings.text(
        process.env.EMAIL_FROM ?? "Let's Go Play Tennis <noreply@invites.letsgoplaytennis.app>",
      ),
    },
  }),
});
