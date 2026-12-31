import { expect, test } from "vitest";
import { shareSeveralText, shareText } from "./share-text.ts";

const link = "https://example.com/join#abc";

test("the message has what a person needs to decide, and the link on its own line", () => {
  expect(
    shareText("Tue, Dec 29, 6:00 PM", { format: "doubles", court: { kind: "booked", name: "Club" } }, link),
  ).toBe(`Tennis on Tue, Dec 29, 6:00 PM, Club, doubles. Join here:\n${link}`);
  expect(
    shareText("Tue, Dec 29, 6:00 PM", { format: "either", court: { kind: "walkOn", name: "Park" } }, link),
  ).toBe(`Tennis on Tue, Dec 29, 6:00 PM, walk-on at Park, singles or doubles. Join here:\n${link}`);
  expect(shareText("Tue, Dec 29, 6:00 PM", { format: "singles", court: { kind: "needed" } }, link)).toBe(
    `Tennis on Tue, Dec 29, 6:00 PM, singles. Join here:\n${link}`,
  );
});

test("the message for several sessions has a line for each, and one link", () => {
  expect(
    shareSeveralText(
      [
        { time: "Tue, Jan 5, 7:00 PM", format: "singles", court: { kind: "booked", name: "Club" } },
        { time: "Sat, Jan 9, 9:00 AM", format: "either", court: { kind: "walkOn", name: "Park" } },
      ],
      link,
    ),
  ).toBe(
    `Tennis, pick a time:\nTue, Jan 5, 7:00 PM, Club, singles\nSat, Jan 9, 9:00 AM, walk-on at Park, singles or doubles\n${link}`,
  );
});
