import { expect, test } from "vitest";
import { pooled, previewDatabase } from "./preview-databases.ts";

test("each branch gets its own database name, which Postgres does not cut", () => {
  expect(previewDatabase("instant-feedback")).toMatch(/^preview_instant_feedback_[0-9a-f]{6}$/);
  expect(previewDatabase("fix/header")).not.toBe(previewDatabase("fix-header"));
  const long = previewDatabase("a".repeat(200));
  expect(long).toMatch(/^preview_a+_[0-9a-f]{6}$/);
  expect(long.length).toBeLessThanOrEqual(63);
  expect(previewDatabase("🎾")).toMatch(/^preview_branch_[0-9a-f]{6}$/);
});

test("the app uses Neon's connection pool, and another server as it is", () => {
  expect(pooled("postgres://me:x@ep-a-b-1.us-west-2.aws.neon.tech/app?sslmode=require")).toBe(
    "postgres://me:x@ep-a-b-1-pooler.us-west-2.aws.neon.tech/app?sslmode=require",
  );
  const already = "postgres://me:x@ep-a-b-1-pooler.us-west-2.aws.neon.tech/app";
  expect(pooled(already)).toBe(already);
  expect(pooled("postgres://me:x@127.0.0.1:5432/app")).toBe("postgres://me:x@127.0.0.1:5432/app");
});
