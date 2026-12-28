import { expect, test } from "vitest";
import { hasCommonEnding } from "./email-ending.ts";

test.each(["ana@example.com", "Ana@Example.COM", "ana@mail.example.edu", "ana@example.uk"])(
  "%s goes through",
  (email) => expect(hasCommonEnding(email)).toBe(true),
);

test.each(["ana@example.ccom", "ana@example.con", "ana@example.co", "ana@examplecom", "ana.com@example"])(
  "%s gets a warning",
  (email) => expect(hasCommonEnding(email)).toBe(false),
);
