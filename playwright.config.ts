import { defineConfig, devices } from "@playwright/test";
import { loadEnv } from "./lib/load-env.ts";

loadEnv();
const port = process.env.E2E_PORT;
if (!port || !process.env.E2E_DATABASE_URL) throw new Error("Run scripts/setup.sh first.");

// Next to the app's port, and far from the ports that setup gives to other checkouts.
const mailboxPort = String(Number(port) + 20_000);
process.env.MAILBOX_URL = `http://127.0.0.1:${mailboxPort}`;

/** Made up. The mailbox stands in for Meta too, and the tests sign with the same app secret. */
export const whatsapp = { number: "15550001111", numberId: "1000", appSecret: "for-tests" };

// The tests use the built app, on their own port and database. You can keep `pnpm dev` open.
export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  // No retries: they hide a test that fails only sometimes.
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    // For agents that have no browser. GitHub keeps them with the run.
    screenshot: process.env.CI ? "on" : "off",
    // A browser of your own, for a machine that cannot download one.
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "node tests/e2e/mailbox.ts",
      url: process.env.MAILBOX_URL,
      reuseExistingServer: false,
      env: { MAILBOX_PORT: mailboxPort },
    },
    {
      command: "node scripts/db.ts reset e2e && pnpm build && pnpm preview",
      url: `http://localhost:${port}`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        PORT: port,
        DATABASE_URL: process.env.E2E_DATABASE_URL,
        DEV_SIGN_IN: "true",
        RESEND_API_KEY: "for-tests",
        RESEND_URL: process.env.MAILBOX_URL,
        WHATSAPP_NUMBER: whatsapp.number,
        WHATSAPP_NUMBER_ID: whatsapp.numberId,
        WHATSAPP_APP_SECRET: whatsapp.appSecret,
        WHATSAPP_ACCESS_TOKEN: "for-tests",
        WHATSAPP_VERIFY_TOKEN: "for-tests",
        WHATSAPP_URL: process.env.MAILBOX_URL,
      },
    },
  ],
});
