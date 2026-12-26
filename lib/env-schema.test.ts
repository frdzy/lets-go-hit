import { expect, test } from "vitest";
import { parseEnv } from "./env-schema.ts";

const good = {
  HYPERDRIVE: { connectionString: "postgres://localhost/app" },
  SESSION_SECRET: "a".repeat(32),
  DEV_SIGN_IN: "false",
  RESEND_URL: "https://api.example.com/emails",
  EMAIL_FROM: "app@example.com",
};

test("reads the settings", () => {
  expect(parseEnv(good)).toMatchObject({ DEV_SIGN_IN: false, SESSION_SECRET: good.SESSION_SECRET });
  expect(parseEnv({ ...good, DEV_SIGN_IN: "true" }).DEV_SIGN_IN).toBe(true);
});

test("the email key can be missing or empty", () => {
  expect(parseEnv(good).RESEND_API_KEY).toBeUndefined();
  expect(parseEnv({ ...good, RESEND_API_KEY: "" }).RESEND_API_KEY).toBeUndefined();
  expect(parseEnv({ ...good, RESEND_API_KEY: "key" }).RESEND_API_KEY).toBe("key");
});

test("names every bad setting and prints no value", () => {
  const read = () => parseEnv({ SESSION_SECRET: "too-short", DEV_SIGN_IN: "yes" });
  expect(read).toThrow(
    "Missing or wrong settings: HYPERDRIVE, SESSION_SECRET, DEV_SIGN_IN, RESEND_URL, EMAIL_FROM",
  );
  expect(read).not.toThrow("too-short");
});
