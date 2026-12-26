import { expect, test } from "@playwright/test";

test("several browsers can sign in as the same sample user at once", async ({ browser, baseURL }) => {
  const pages = await Promise.all(
    Array.from({ length: 5 }, async () => (await browser.newContext({ baseURL })).newPage()),
  );
  await Promise.all(pages.map((page) => page.goto("/login")));
  await Promise.all(pages.map((page) => page.getByRole("button", { name: "Large", exact: true }).click()));
  for (const page of pages) await expect(page.getByRole("heading", { name: "Schedules" })).toBeVisible();
  await Promise.all(pages.map((page) => page.context().close()));
});
