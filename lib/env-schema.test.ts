import { expect, test } from "vitest";
import { parseEnv } from "./env-schema.ts";

const good = {
  HYPERDRIVE: { connectionString: "postgres://localhost/app" },
  SESSION_SECRET: "a".repeat(32),
  DEV_SIGN_IN: "false",
};

test("reads the settings", () => {
  expect(parseEnv(good)).toMatchObject({ DEV_SIGN_IN: false, SESSION_SECRET: good.SESSION_SECRET });
  expect(parseEnv({ ...good, DEV_SIGN_IN: "true" }).DEV_SIGN_IN).toBe(true);
});

test("names every bad setting and prints no value", () => {
  const read = () => parseEnv({ SESSION_SECRET: "too-short", DEV_SIGN_IN: "yes" });
  expect(read).toThrow("Missing or wrong settings: HYPERDRIVE, SESSION_SECRET, DEV_SIGN_IN");
  expect(read).not.toThrow("too-short");
});
