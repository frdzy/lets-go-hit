import { expect, test } from "vitest";
import { isLocalHost } from "./local-host.ts";

test.each(["localhost", "localhost:3000", "guest-import.localhost:3002", "127.0.0.1:3000", "LOCALHOST"])(
  "%s is local",
  (host) => expect(isLocalHost(host)).toBe(true),
);

test.each([null, "", "example.com", "localhost.example.com", "notlocalhost", "example.com:3000"])(
  "%s is not local",
  (host) => expect(isLocalHost(host)).toBe(false),
);
