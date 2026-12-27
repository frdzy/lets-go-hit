import { expect, test } from "vitest";
import { isPlain, plainOr } from "./plain-name.ts";

test("names of people are fine", () => {
  for (const name of ["Lee", "J.R. Smith", "St. John", "José Álvarez", "O'Neil-Park", "李雷", "Sam (work)"])
    expect(isPlain(name), name).toBe(true);
});

test("web addresses and hidden characters are not", () => {
  for (const name of ["Win at spam.example", "https://x", "www.x", "Lee\nBcc: x", "x.co/abc", "Lee\u202e"])
    expect(isPlain(name), name).toBe(false);
  expect(plainOr("Visit spam.example", null)).toBeNull();
  expect(plainOr("Park courts", null)).toBe("Park courts");
  expect(plainOr("", "A player")).toBe("A player");
});
