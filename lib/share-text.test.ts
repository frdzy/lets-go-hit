import { expect, test } from "vitest";
import { shareText } from "./share-text.ts";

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

test("with WhatsApp, the link to the chat comes first", () => {
  const chat = "https://wa.me/15550001111?text=Hi";
  const session = { format: "singles", court: { kind: "needed" } } as const;
  expect(shareText("Tue, Dec 29, 6:00 PM", session, link, chat)).toBe(
    `Tennis on Tue, Dec 29, 6:00 PM, singles. Join on WhatsApp:\n${chat}\n\nOr with your email:\n${link}`,
  );
});
