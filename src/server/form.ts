import { notFound } from "@tanstack/react-router";
import { z } from "zod";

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
/** The browser adds the time zone, see action-form.tsx. */
export const time = z.iso.datetime().transform((value) => new Date(value));

/** The same answer for a record that does not exist and for one that is not yours. */
export function found<T>(record: T | null | false): T {
  if (record === null || record === false) throw notFound();
  return record;
}
