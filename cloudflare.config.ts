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
    // Cloudflare makes the DNS records and the certificates for these at deploy. A name that was added
    // by hand and is not here goes away at the next one.
    domains: ["gotacourt.com", "www.gotacourt.com"],
    // Gives each preview an address. Cloudflare Access decides who can open it.
    previewUrls: true,
    // Keeps the logs of the deployed app. The part of an address after ? is left out.
    observability: { redactQueryString: true, logs: { enabled: true } },
    // The app sees only the values listed here. lib/env.ts checks them.
    env: {
      DATABASE_URL: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
      DEV_SIGN_IN: bindings.text(process.env.DEV_SIGN_IN ?? "false"),
      RESEND_API_KEY: bindings.secret(),
      RESEND_URL: bindings.text(process.env.RESEND_URL ?? "https://api.resend.com/emails"),
      EMAIL_FROM: bindings.text(
        process.env.EMAIL_FROM ?? "Got a Court <noreply@invites.letsgoplaytennis.app>",
      ),
    },
  }),
});
