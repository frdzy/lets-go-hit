import { expect, test, type Page } from "@playwright/test";

/** Both screen sizes run at once on one database, so each test makes its own people and records. */
const unique = (word: string) =>
  `${word}-${test.info().project.name}-${Math.random().toString(36).slice(2, 8)}`;

async function readCode(email: string) {
  let code: string | undefined;
  await expect(async () => {
    const mails = (await (await fetch(process.env.MAILBOX_URL!)).json()) as { to: string[]; text: string }[];
    code = mails.findLast(({ to }) => to.includes(email.toLowerCase()))?.text.match(/\d{6}/)?.[0];
    expect(code).toBeDefined();
  }).toPass();
  return code!;
}

const sampleUser = async (page: Page, name: string) => {
  await page.goto("/login");
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Schedules" })).toBeVisible();
};

const main = (page: Page) => page.getByRole("main");

test("www leads to the address without it", async ({ page, baseURL }) => {
  await page.goto(`${baseURL!.replace("//", "//www.")}/login`);
  await expect(page).toHaveURL(`${baseURL}/login`);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

/** Holds each call to the server until the test lets it go or cuts it, as a very slow connection does. */
async function hold(page: Page, method: "GET" | "POST") {
  let decide: (how: "go" | "cut") => void;
  const decision = new Promise<"go" | "cut">((resolve) => (decide = resolve));
  await page.route(/\/(_serverFn|api\/auth)\//, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await ((await decision) === "go" ? route.continue() : route.abort());
  });
  return async (how: "go" | "cut") => {
    decide(how);
    await page.unrouteAll({ behavior: "wait" });
  };
}

/**
 * Leaves the page before the server has answered, then loads it until it shows the change.
 * A change that got lost never shows.
 */
const reloadUntil = (page: Page, shows: () => Promise<void>) =>
  expect(async () => {
    await page.reload();
    await shows();
  }).toPass();

test("a new person signs in with a code and gives a name", async ({ page }) => {
  const email = `${unique("New")}@Example.com`;
  await page.goto("/");
  await page.getByRole("link", { name: "Get started" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();

  const code = await readCode(email);
  await page.getByLabel("Code").fill(code === "000000" ? "111111" : "000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("This code is wrong or too old.");

  await page.getByLabel("Code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "What is your name?" })).toBeVisible();
  await page.getByLabel("Name").fill("Nia");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("No schedules yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Nia" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Get started" })).toBeVisible();
  await page.goto("/reservations");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("add a court and a reservation, change its schedule, then delete all", async ({ page }) => {
  const court = unique("Court");
  await sampleUser(page, "Empty");

  await page.getByRole("link", { name: "Courts" }).click();
  await page.getByRole("link", { name: "New court" }).click();
  await page.getByLabel("Name").fill(court);
  await page.getByLabel("Address").fill("1 Made-up Road");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(main(page).getByRole("link", { name: court })).toBeVisible();

  await page.getByRole("link", { name: "Reservations" }).click();
  await page.getByRole("link", { name: "New reservation" }).click();
  await page.getByLabel("Begin").fill("2035-03-04T18:30");
  await page.getByLabel("End").fill("2035-03-04T20:00");
  await page.getByLabel("Court").selectOption(court);
  await page.getByRole("button", { name: "Save" }).click();
  const reservation = main(page).getByRole("listitem").filter({ hasText: court });
  await expect(reservation).toContainText("Mar 4, 2035");
  await expect(reservation).toContainText("6:30");

  await page.getByRole("link", { name: "Schedules" }).click();
  const schedule = main(page).getByRole("listitem").filter({ hasText: court });
  await expect(schedule).toContainText("Empty");
  await schedule.getByRole("link").click();
  await expect(page.getByText("Empty (you): confirmed")).toBeVisible();
  await expect(page.getByRole("link", { name: "Schedules" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page.getByLabel("Begin")).toHaveValue("2035-03-04T18:30");
  await page.getByLabel("Begin").fill("2035-03-05T07:15");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(schedule).toContainText("Mar 5, 2035");
  await expect(schedule).toContainText("7:15");

  page.on("dialog", (dialog) => dialog.accept());
  await schedule.getByRole("link").click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Schedules" })).toBeVisible();
  await expect(schedule).toBeHidden();

  await page.getByRole("link", { name: "Reservations" }).click();
  await reservation.getByRole("link").click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Reservations" })).toBeVisible();
  await expect(reservation).toBeHidden();

  await page.getByRole("link", { name: "Courts" }).click();
  await main(page).getByRole("link", { name: court }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Courts" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: court })).toBeHidden();
});

test("a schedule without a reservation", async ({ page }) => {
  await sampleUser(page, "Empty");
  await page.getByRole("link", { name: "New schedule" }).click();
  await page.getByLabel("Begin").fill("2036-06-07T09:00");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(main(page).getByRole("listitem").filter({ hasText: "Jun 7, 2036" }).first()).toBeVisible();
});

test("a player sees a schedule and confirms, but cannot change it", async ({ page }) => {
  await sampleUser(page, "Gus");
  await main(page).getByRole("listitem").getByRole("link").first().click();
  await expect(page.getByText("Olive: confirmed")).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Delete" })).toBeHidden();
  // The other screen size can be first.
  const confirm = page.getByRole("button", { name: "Confirm" });
  if (await confirm.isVisible()) {
    const letGo = await hold(page, "POST");
    await confirm.click();
    await expect(page.getByText("Gus (you): confirmed")).toBeVisible();
    await expect(confirm).toBeHidden();
    await letGo("go");
    await reloadUntil(page, () =>
      expect(page.getByText("Gus (you): confirmed")).toBeVisible({ timeout: 1000 }),
    );
  }
  await expect(page.getByText("Gus (you): confirmed")).toBeVisible();

  const address = page.url();
  await page.goto(`${address}/edit`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Get started" })).toBeVisible();
  await sampleUser(page, "Empty");
  await page.goto(address);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("each click shows something before the server answers", async ({ page }) => {
  const email = `${unique("slow")}@example.com`;
  const court = unique("Slow court");
  const inList = main(page).getByRole("link", { name: court });
  page.on("dialog", (dialog) => dialog.accept());

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  let letGo = await hold(page, "POST");
  const send = page.getByRole("button", { name: "Email me a code" });
  await send.click();
  await expect(send).toBeDisabled();
  await letGo("go");
  await page.getByLabel("Code").fill(await readCode(email));
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByLabel("Name").fill("Slow");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("No schedules yet")).toBeVisible();

  // Another page
  const tabs = page.getByRole("navigation");
  letGo = await hold(page, "GET");
  await tabs.getByRole("link", { name: "Courts" }).click();
  await expect(tabs.getByRole("link", { name: "Courts" })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: "Schedules" })).not.toHaveAttribute("aria-current");
  await expect(page.getByRole("heading", { name: "Courts" })).toBeVisible();
  await expect(page.getByRole("status", { name: "Loading" })).toBeVisible();
  await letGo("go");
  await expect(main(page).getByRole("listitem").first()).toBeVisible();

  // A form that the server does not get keeps what the person typed
  await page.getByRole("link", { name: "New court" }).click();
  await page.getByLabel("Name").fill(court);
  letGo = await hold(page, "POST");
  const save = page.getByRole("button", { name: "Save" });
  await save.click();
  await expect(save).toBeDisabled();
  await letGo("cut");
  await expect(page.getByRole("alert")).toContainText("Could not save this.");
  await expect(page.getByLabel("Name")).toHaveValue(court);
  await save.click();
  await expect(inList).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();

  // A record that the server does not delete comes back
  await inList.click();
  letGo = await hold(page, "POST");
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Courts" })).toBeVisible();
  await expect(main(page).getByRole("listitem").first()).toBeVisible();
  await expect(inList).toBeHidden();
  await letGo("cut");
  await expect(page.getByRole("alert")).toContainText(`Could not delete ${court}.`);
  await expect(inList).toBeVisible();

  await inList.click();
  letGo = await hold(page, "POST");
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(main(page).getByRole("listitem").first()).toBeVisible();
  await expect(inList).toBeHidden();
  await letGo("go");
  await reloadUntil(page, async () => {
    await expect(main(page).getByRole("listitem").first()).toBeVisible();
    await expect(inList).toBeHidden({ timeout: 1000 });
  });
});

test("past schedules and long lists fit the screen", async ({ page }) => {
  await sampleUser(page, "Olive");
  await page.getByRole("link", { name: "Past" }).click();
  await expect(page.getByRole("link", { name: "Past" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Upcoming" })).not.toHaveAttribute("aria-current");
  await expect(main(page).getByRole("listitem")).toContainText("Made-up Tennis Club");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Get started" })).toBeVisible();

  await sampleUser(page, "Large");
  await expect(main(page).getByRole("listitem")).toHaveCount(50);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the old addresses still lead somewhere", async ({ page, request }) => {
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(await (await request.get("/healthz")).text()).toBe("ok");
  expect((await request.post("/api/auth/sign-up/email", { data: {} })).status()).toBe(404);
});
