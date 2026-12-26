import { expect, test } from "vitest";
import { assertLocal } from "./db.ts";

test("local database commands refuse another machine", () => {
  expect(() => assertLocal("postgres://me:x@127.0.0.1:5432/app_dev")).not.toThrow();
  expect(() => assertLocal("postgres://me:x@localhost/app_dev")).not.toThrow();
  expect(() => assertLocal("postgres://me:x@db.example.com/app")).toThrow(
    "db.example.com is not this machine",
  );
  expect(() => assertLocal("postgres://me:x@localhost.example.com/app")).toThrow("not this machine");
});
