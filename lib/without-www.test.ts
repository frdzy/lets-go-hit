import { expect, test } from "vitest";
import { withoutWww } from "./without-www.ts";

test("removes www and keeps the rest of the address", () => {
  expect(withoutWww("https://www.example.com/schedules/1?past=true")).toBe(
    "https://example.com/schedules/1?past=true",
  );
  expect(withoutWww("http://www.localhost:3000/")).toBe("http://localhost:3000/");
});

test.each(["https://example.com/", "https://www-example.com/", "https://app.www.example.com/"])(
  "%s stays as it is",
  (address) => expect(withoutWww(address)).toBeNull(),
);
