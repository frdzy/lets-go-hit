import { expect, test } from "vitest";
import { phoneFrom, phoneText } from "./phone.ts";

test("a number is the same however someone types it", () => {
  for (const typed of ["(415) 555-0123", "415.555.0123", "1 415 555 0123", "+1 415-555-0123"])
    expect(phoneFrom(typed)).toBe("14155550123");
  expect(phoneFrom("+44 20 7946 0123")).toBe("442079460123");
});

test("a number that cannot be right is no number", () => {
  for (const typed of ["", "555-0123", "020 7946 0123", "+0 123 456 789", "415 555 0123 x4", "1+4155550123"])
    expect(phoneFrom(typed)).toBeNull();
});

test("a number is easy to read", () => {
  expect(phoneText("14155550123")).toBe("+1 415 555 0123");
  expect(phoneText("442079460123")).toBe("+442079460123");
});
