import { notFound } from "@tanstack/react-router";
import { z } from "zod";
import { formats } from "../../lib/places.ts";
import { isPlain } from "../../lib/plain-name.ts";

/** Reads a form that the browser sent. A missing or wrong value stops the call. */
export const form =
  <T extends z.ZodType>(schema: T) =>
  (data: unknown): z.output<T> => {
    if (!(data instanceof FormData)) throw new Error("Expected a form.");
    return schema.parse(Object.fromEntries(data));
  };

export const id = z.string().min(1);
export const text = z.string().trim().min(1).max(200);
/** An empty field is null in the database. */
export const optionalText = z
  .string()
  .trim()
  .max(2000)
  .transform((value) => value || null);
/** From a list with "none" in it. Without the field, the record keeps what it has. */
export const optionalId = z
  .string()
  .transform((value) => value || null)
  .optional();
export const format = z.enum(formats);
/** The sign-in compares addresses in small letters. */
export const email = z.email().max(254).toLowerCase();
/** The browser fills it in, see invite-form.tsx. */
export const timeZone = z.string().transform((value) => {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value || "UTC" }).resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
});
/** The browser adds the time zone, see action-form.tsx. */
export const time = z.iso.datetime().transform((value) => new Date(value));
/** An empty field is null in the database. */
export const optionalTime = z.union([z.literal("").transform(() => null), time]);

/** The same answer for a record that does not exist and for one that is not yours. */
export function found<T>(record: T | null | false): T {
  if (record === null || record === false) throw notFound();
  return record;
}

/** For a refusal that the person can do something about. ActionForm shows it and keeps the form as it is. */
export type Refused = { problem: string };

/** Emails to other people hold this name. Gives what to say when it is not a name. */
export const nameProblem = (name: string): Refused | null =>
  name.length > 60
    ? { problem: "Use a shorter name." }
    : isPlain(name)
      ? null
      : { problem: "A name can't have a web address in it." };
