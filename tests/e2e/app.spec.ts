import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";

/** Both screen sizes run at once on one database, so each test makes its own people and records. */
const unique = (word: string) =>
  `${word}-${test.info().project.name}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Gives a browser an internet address of its own, as Cloudflare does for each visitor. Without it,
 * all tests look like one visitor, who can ask for only five sign-in codes a minute.
 */
const ownAddress = (context: BrowserContext) => {
  const part = () => Math.floor(Math.random() * 256);
  return context.setExtraHTTPHeaders({ "cf-connecting-ip": `198.18.${part()}.${part()}` });
};
test.beforeEach(({ context }) => ownAddress(context));

/** Another person, with a browser of their own. */
async function anotherPerson(browser: Browser) {
  const context = await browser.newContext();
  await ownAddress(context);
  return context.newPage();
}

/** What the last email to this address holds, once it has come. */
async function readMail(email: string, what: RegExp) {
  let found: string | undefined;
  await expect(async () => {
    const mails = (await (await fetch(process.env.MAILBOX_URL!)).json()) as { to: string[]; text: string }[];
    // Not only the last one, because several tests write to the address of a sample user.
    const texts = mails.filter(({ to }) => to.includes(email.toLowerCase())).map(({ text }) => text);
    found = texts.map((text) => text.match(what)?.[0]).findLast((match) => match !== undefined);
    expect(found).toBeDefined();
  }).toPass();
  return found!;
}
const readCode = (email: string) => readMail(email, /\d{6}/);
const readLink = (email: string) => readMail(email, /http\S+\/invites#\S+/);

const sampleUser = async (page: Page, name: string) => {
  await page.goto("/login");
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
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
  await expect(page.getByText("No sessions yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Nia" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Get started" })).toBeVisible();
  await page.goto("/schedules/new");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("a mistyped email is easy to fix", async ({ page }) => {
  const name = unique("typo");
  await page.goto("/login");
  const field = page.getByLabel("Email");
  const send = page.getByRole("button", { name: "Email me a code" });

  const warning = "Double check your spelling. Submit again if you’re sure.";
  await field.fill(`${name}@example.ccom`);
  await send.click();
  await expect(page.getByRole("alert")).toHaveText(warning);
  await expect(field).toHaveValue(`${name}@example.ccom`);

  // Another address gets its own warning. The same one again is what the person means.
  await field.fill(`${name}@example.tennis`);
  await send.click();
  await expect(page.getByRole("alert")).toHaveText(warning);
  await send.click();
  await page.getByLabel("Code").fill(await readCode(`${name}@example.tennis`));
  await page.getByRole("button", { name: "Start again" }).click();

  await field.fill(`${name}x@example.com`);
  await send.click();
  await expect(
    page.getByText(
      `If the email ${name}x@example.com exists, we sent a code. If you don’t receive it in 2 minutes, double check your spelling.`,
    ),
  ).toBeVisible();
  await fits(page);

  await page.getByRole("button", { name: "Start again" }).click();
  await expect(field).toHaveValue(`${name}x@example.com`);
  await field.fill(`${name}@example.com`);
  await send.click();
  await page.getByLabel("Code").fill(await readCode(`${name}@example.com`));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "What is your name?" })).toBeVisible();
});

/** The value of a date field on this day from now, in the time zone of the browser. */
const fieldValue = (page: Page, days: number, time: string) =>
  page.evaluate(
    ([days, time]) => {
      const at = new Date();
      at.setDate(at.getDate() + days);
      const pad = (value: number) => String(value).padStart(2, "0");
      return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${time}`;
    },
    [days, time] as const,
  );

const fits = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

test("add a court and a session with a booking, change both, then delete all", async ({ page }) => {
  const court = unique("Court");
  await sampleUser(page, "Empty");

  await page.getByRole("link", { name: "Courts" }).click();
  await page.getByRole("link", { name: "New court" }).click();
  await page.getByLabel("Name").fill(court);
  await page.getByLabel("Address").fill("1 Made-up Road");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(main(page).getByRole("link", { name: court })).toBeVisible();

  const tabs = page.getByRole("navigation");
  await tabs.getByRole("link", { name: "Calendar" }).click();
  await page.getByRole("link", { name: "New session" }).first().click();
  await page.getByLabel("Begin").fill("2035-03-04T18:30");
  await page.getByRole("button", { name: "Booked" }).click();
  await expect(page.getByLabel("Booked from")).toHaveValue("2035-03-04T18:30");
  await page.getByLabel("Which court").selectOption(court);
  await page.getByLabel("Booked until").fill("2035-03-04T18:00");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toContainText("The court must be booked until after it begins.");
  await expect(page.getByLabel("Begin")).toHaveValue("2035-03-04T18:30");
  await page.getByLabel("Booked until").fill("2035-03-04T20:00");
  await page.getByRole("button", { name: "Save" }).click();

  // The page of the new session, where the other players come in
  await expect(page.getByText("Empty (you): confirmed")).toBeVisible();
  await expect(main(page)).toContainText(`${court} until 8:00`);
  await expect(tabs.getByRole("link", { name: "Calendar" })).toHaveAttribute("aria-current", "page");

  // A new time for the session does not move the booking, so the page shows both
  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page.getByLabel("Begin")).toHaveValue("2035-03-04T18:30");
  await expect(page.getByLabel("Booked until")).toHaveValue("2035-03-04T20:00");
  await page.getByLabel("Begin").fill("2035-03-04T19:00");
  await page.getByLabel("End (optional)").fill("2035-03-04T21:00");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("7:00");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("9:00");
  await expect(main(page)).toContainText(`${court}, booked for`);

  await tabs.getByRole("link", { name: "Calendar" }).click();
  const session = main(page).getByRole("listitem").filter({ hasText: court });
  await expect(session).toContainText("Mar 4, 2035");
  await expect(session.getByRole("img", { name: "Court booked, 1 of 2 players" })).toBeVisible();

  page.on("dialog", (dialog) => dialog.accept());
  await session.getByRole("link").first().click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
  await expect(session).toBeHidden();

  await tabs.getByRole("link", { name: "Courts" }).click();
  await main(page).getByRole("link", { name: court }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Courts" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: court })).toBeHidden();
});

/** The outline of a small court, or of the big one in its region. */
async function outlineIs(court: Locator, look: "solid" | "dotted" | "dashed") {
  const line = court.locator("rect").last();
  await expect(line).toBeVisible();
  const { dash, times } = await line.evaluate((rect: SVGRectElement) => {
    const parts = (getComputedStyle(rect).strokeDasharray.match(/[\d.]+/g) ?? []).map(Number);
    const length = rect.pathLength.baseVal || rect.getTotalLength();
    return { dash: parts[0], times: length / parts.reduce((sum, part) => sum + part, 0) };
  });
  expect(dash === undefined ? "solid" : dash ? "dashed" : "dotted").toBe(look);
  // If they do not fit a whole number of times, two of them touch where the line closes.
  if (dash !== undefined) expect(times).toBeCloseTo(Math.round(times), 2);
}
const bigCourt = (page: Page, game: string) => page.getByRole("region", { name: game });

test("a day in the weeks leads to a new session, then to that session in the list", async ({ page }) => {
  await sampleUser(page, "Empty");
  const weeks = page.getByRole("table", { name: "The next three weeks" });
  await expect(weeks.getByRole("cell")).toHaveCount(21);
  await expect(weeks.locator('[aria-current="date"]')).toHaveCount(1);

  // Both days are always in the three weeks. Each screen size has its own.
  const begin = await fieldValue(page, test.info().project.name === "phone" ? 5 : 6, "18:00");
  await weeks.locator(`a[href$="day=${begin.slice(0, 10)}"]`).click();
  await expect(page.getByLabel("Begin")).toHaveValue(begin);
  await page.getByLabel("Game").selectOption("Singles");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Empty (you): confirmed")).toBeVisible();
  await outlineIs(bigCourt(page, "Singles"), "dotted");

  // A second one on the same day, later, as a walk-on
  await page.getByRole("link", { name: "Calendar" }).click();
  await page.getByRole("link", { name: "New session", exact: true }).click();
  await page.getByLabel("Begin").fill(begin.replace("18:00", "20:00"));
  await page.getByLabel("Game").selectOption("Doubles");
  await page.getByRole("button", { name: "Walk-on" }).click();
  await page.getByLabel("Which court").selectOption("Golden Gate Park");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(main(page)).toContainText("Walk-on at Golden Gate Park");
  await outlineIs(bigCourt(page, "Doubles"), "dashed");

  const date = new Date(begin).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  await page.getByRole("link", { name: "Calendar" }).click();
  const both = weeks.getByRole("link", {
    name: `${date.split(",")[0]}: Needs a court, 1 of 2 players; Walk-on, 1 of 4 players`,
  });
  await expect(both).toBeVisible();
  const list = main(page).getByRole("listitem").filter({ hasText: date });
  await expect(list).toHaveCount(2);
  await both.click();
  await expect(page).toHaveURL(/#[0-9a-f-]{36}$/);
  await expect(both).toHaveAttribute("aria-current", "page");
  await fits(page);

  // Only the first one needs a court
  await list.getByRole("link", { name: "Add court" }).click();
  await expect(page.getByRole("heading", { name: "Edit session" })).toBeVisible();
  await page.getByRole("button", { name: "Booked" }).click();
  await page.getByLabel("Which court").selectOption("Made-up Tennis Club");
  await page.getByLabel("Booked until").fill(begin.replace("18:00", "19:30"));
  await page.getByRole("button", { name: "Save" }).click();
  await expect(main(page)).toContainText("Made-up Tennis Club until 7:30");
  await outlineIs(bigCourt(page, "Singles"), "solid");
  await page.getByRole("link", { name: "Calendar" }).click();
  await expect(list.first()).toContainText("Made-up Tennis Club until 7:30");
  await expect(list.getByRole("link", { name: "Add court" })).toBeHidden();
});

test("the calendar shows each kind of court, and who waits", async ({ page }) => {
  await sampleUser(page, "Olive");
  const list = main(page).getByRole("listitem");
  await outlineIs(list.getByRole("img", { name: "Needs a court, 1 of 2 players", exact: true }), "dotted");
  await outlineIs(list.getByRole("img", { name: "Walk-on, 3 of 4 players" }), "dashed");
  await outlineIs(list.getByRole("img", { name: "Court booked, 4 of 4 players, 2 waiting" }), "solid");
  await fits(page);
});

test("a player sees a session and confirms, but cannot change it", async ({ page }) => {
  await sampleUser(page, "Gus");
  const asked = main(page).getByRole("listitem").filter({ hasText: "Olive" }).first();
  await expect(asked).toContainText("Golden Gate Park");
  await asked.getByRole("link").first().click();
  await expect(page.getByText("Olive: confirmed")).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Delete" })).toBeHidden();
  // The other screen size can be first.
  const confirm = page.getByRole("button", { name: "I’m in" });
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

/** A new session of Empty, open on the page, on a day far from the three weeks. */
async function newSession(page: Page, game: string) {
  const day = String(1 + Math.floor(Math.random() * 28)).padStart(2, "0");
  const month = String(1 + Math.floor(Math.random() * 12)).padStart(2, "0");
  const year = 2040 + Math.floor(Math.random() * 50);
  const begin = `${year}-${month}-${day}T18:00`;
  await sampleUser(page, "Empty");
  await page.getByRole("link", { name: "New session", exact: true }).click();
  await page.getByLabel("Begin").fill(begin);
  await page.getByLabel("Game").selectOption(game);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Players" })).toBeVisible();
}

async function inviteFriend(page: Page, name: string, email: string) {
  await page.getByRole("button", { name: "Invite a friend" }).click();
  await page.getByLabel("Friend’s name").fill(name);
  await page.getByLabel("Friend’s email").fill(email);
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByText(`${name}: invited`)).toBeVisible();
}

test("a friend answers an invite without an account", async ({ page, browser }) => {
  const email = `${unique("lee")}@example.com`;
  await newSession(page, "Doubles");
  const court = page.getByRole("region", { name: "Doubles" }).getByRole("listitem");
  await expect(court).toHaveText(["Empty", "TBD", "TBD", "TBD"]);

  await page.getByRole("button", { name: "Add confirmed name" }).click();
  await page.getByLabel("Name").fill("Visit spam.example");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("A name can't have a web address in it.");
  await page.getByLabel("Name").fill("Alice");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Alice: confirmed")).toBeVisible();
  await expect(court).toHaveText(["Empty", "Alice", "TBD", "TBD"]);

  await page.getByRole("button", { name: "Invite a friend" }).click();
  await page.getByRole("button", { name: "Phone" }).click();
  await expect(page.getByText("Phone invites are coming soon")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send invite" })).toBeHidden();
  await page.getByRole("button", { name: "Cancel" }).click();

  await inviteFriend(page, "Lee", email);
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByText("email not sent")).toBeHidden();
  await expect(court).toHaveText(["Empty", "Alice", "Lee?", "TBD"]);

  const friend = await anotherPerson(browser);
  await friend.goto(await readLink(email));
  await expect(friend.getByRole("heading", { name: "Empty invited you to play doubles" })).toBeVisible();
  const places = friend.getByRole("region", { name: "Doubles" }).getByRole("listitem");
  await expect(places).toHaveText(["Empty", "Alice", "TBD", "Maybe you?"]);
  await outlineIs(bigCourt(friend, "Doubles"), "dotted");
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText("You’re in")).toBeVisible();
  await expect(places).toHaveText(["Empty", "Alice", "Lee", "TBD"]);
  await expect(friend.getByRole("link", { name: "Sign in to see your calendar" })).toBeVisible();
  await fits(friend);

  await friend.reload();
  await friend.getByRole("button", { name: "Can’t make it" }).click();
  await expect(friend.getByText("You can’t make it")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Lee: can’t make it")).toBeVisible();
});

test("the next one waits when it is full, and moves up when someone leaves", async ({ page, browser }) => {
  const email = `${unique("lee")}@example.com`;
  page.on("dialog", (dialog) => dialog.accept());
  await newSession(page, "Singles");
  await page.getByRole("button", { name: "Add confirmed name" }).click();
  await page.getByLabel("Name").fill("Ana");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Ana: confirmed")).toBeVisible();
  await inviteFriend(page, "Lee", email);

  const friend = await anotherPerson(browser);
  const link = await readLink(email);
  await friend.goto(link);
  await friend.getByRole("button", { name: "Join the waitlist" }).click();
  await expect(friend.getByText("You are number 1 on the waitlist")).toBeVisible();

  await page
    .getByRole("listitem")
    .filter({ hasText: "Ana:" })
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(page.getByText("Ana: confirmed")).toBeHidden();
  await expect(page.getByText("Lee: confirmed")).toBeVisible();
  await friend.reload();
  await expect(friend.getByText("You’re in")).toBeVisible();
  // The email about it has a link of its own.
  await readMail(email, /off the waitlist/);
  const second = await readLink(email);
  expect(second).not.toBe(link);
  await friend.goto(second);
  await expect(friend.getByText("You’re in")).toBeVisible();

  await page
    .getByRole("listitem")
    .filter({ hasText: "Lee:" })
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(page.getByText("Lee: confirmed")).toBeHidden();
  await friend.reload();
  await expect(friend.getByRole("heading", { name: "This invite no longer works" })).toBeVisible();
});

test("someone with an account has the invite in their list", async ({ page, browser }) => {
  await newSession(page, "Singles or doubles");
  await inviteFriend(page, "G", "gus@example.com");
  const address = page.url();
  const friend = await anotherPerson(browser);
  await sampleUser(friend, "Gus");
  await friend.goto(address);
  // First, so that a failure shows which page opened in its place.
  await expect(friend.getByRole("heading", { level: 1 })).toContainText("6:00");
  await expect(friend.getByRole("button", { name: "Invite a friend" })).toBeHidden();
  await expect(friend.getByText("gus@example.com")).toBeHidden();
  await expect(friend.getByRole("region", { name: "Singles or doubles" }).getByRole("listitem")).toHaveText([
    "Empty",
    "Maybe you?",
    "TBD if doubles",
    "TBD if doubles",
  ]);
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText("(you): confirmed")).toBeVisible();
  await friend.getByRole("button", { name: "Can’t make it" }).click();
  await expect(friend.getByText("(you): can’t make it")).toBeVisible();
  await expect(friend.getByRole("button", { name: "I’m in" })).toBeVisible();
});

test("an answer puts your row at once where it stays", async ({ page, browser }) => {
  await newSession(page, "Doubles");
  await inviteFriend(page, "Gus", "gus@example.com");
  await inviteFriend(page, "Zoe", `${unique("zoe")}@example.com`);

  const friend = await anotherPerson(browser);
  await sampleUser(friend, "Gus");
  await friend.goto(page.url());
  const rows = main(friend).getByRole("listitem").filter({ hasText: ": " });
  const answers = [
    ["Can’t make it", "can’t make it"],
    ["I’m in", "confirmed"],
    ["Can’t make it", "can’t make it"],
  ] as const;
  for (const [button, status] of answers) {
    const inOrder = [/^Empty: confirmed/, new RegExp(`^Gus \\(you\\): ${status}`), /^Zoe: invited/];
    const letGo = await hold(friend, "POST");
    await rows.filter({ hasText: "(you)" }).getByRole("button", { name: button }).click();
    // Before the server has it, and after
    await expect(rows).toHaveText(inOrder);
    await letGo("go");
    await reloadUntil(friend, () => expect(rows).toHaveText(inOrder, { timeout: 1000 }));
  }
});

/** Empty makes a link for a group on the open session. */
async function groupLink(page: Page) {
  await page.getByRole("button", { name: "Invite a group" }).click();
  await expect(page.getByLabel("Link")).toHaveValue(/\/join#[\w-]{22}$/);
  return page.getByLabel("Link").inputValue();
}

test("a group joins with one link: someone new, then someone with an account", async ({ page, browser }) => {
  const email = `${unique("nia")}@example.com`;
  page.on("dialog", (dialog) => dialog.accept());
  await newSession(page, "Singles");
  const link = await groupLink(page);
  await expect(page.getByRole("button", { name: "Invite a group" })).toBeHidden();
  await fits(page);

  const friend = await anotherPerson(browser);
  await friend.goto(link);
  await expect(friend).toHaveTitle("You’re invited to play tennis");
  await expect(friend.getByRole("heading", { name: "Empty is looking for players" })).toBeVisible();
  const places = friend.getByRole("region", { name: "Singles" }).getByRole("listitem");
  await expect(places).toHaveText(["Empty", "Maybe you?"]);
  await friend.getByRole("button", { name: "I’m in" }).click();
  await friend.getByLabel("Name").fill("Nia");
  await friend.getByLabel("Email").fill(email);
  await friend.getByRole("button", { name: "Email me a code" }).click();
  await friend.getByLabel("Code").fill(await readCode(email));
  await fits(friend);
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText("Nia (you): confirmed")).toBeVisible();
  await expect(friend.getByRole("link", { name: "Nia" })).toBeVisible();
  await expect(friend.getByRole("heading", { name: "Group link" })).toBeHidden();
  await friend.getByRole("button", { name: "Can’t make it" }).click();
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText("Nia (you): confirmed")).toBeVisible();

  // The link leads to the session from now on
  await friend.goto("/");
  await friend.goto(link);
  await expect(friend.getByText("Nia (you): confirmed")).toBeVisible();

  // Someone who is signed in needs one press. It is full, so they wait.
  const gus = await anotherPerson(browser);
  await sampleUser(gus, "Gus");
  await gus.goto(link);
  await gus.getByRole("button", { name: "Join the waitlist" }).click();
  await expect(gus.getByText("Gus (you): number 1 on the waitlist")).toBeVisible();

  // Another day, the page no longer has the link, so it makes one more. The first one still works.
  await page.reload();
  await expect(page.getByText("Gus: number 1 on the waitlist")).toBeVisible();
  await expect(page.getByLabel("Link")).toBeHidden();
  await page.getByRole("button", { name: "Share link" }).click();
  await expect(page.getByLabel("Link")).toHaveValue(/\/join#[\w-]{22}$/);
  const second = await page.getByLabel("Link").inputValue();
  expect(second).not.toBe(link);
  const visitor = await anotherPerson(browser);
  for (const each of [link, second]) {
    await visitor.goto("/healthz");
    await visitor.goto(each);
    await expect(visitor.getByRole("button", { name: "Join the waitlist" })).toBeVisible();
  }

  await page
    .getByRole("listitem")
    .filter({ hasText: "Gus:" })
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(page.getByText("Gus: number 1")).toBeHidden();
  await gus.goto("/");
  await gus.goto(link);
  await expect(gus.getByRole("heading", { name: "You can’t join with this link" })).toBeVisible();

  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByRole("button", { name: "Invite a group" })).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
});

test("a guest of a team sees no names until someone shows them", async ({ page, browser }) => {
  const team = unique("Aces");
  const name = unique("Nia");
  const email = `${name}@example.com`;
  page.on("dialog", (dialog) => dialog.accept());

  await sampleUser(page, "Empty");
  await page.getByRole("link", { name: "Teams" }).click();
  await page.getByRole("link", { name: "New team" }).click();
  await page.getByLabel("Name").fill(team);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: team })).toBeVisible();
  await expect(page.getByText("Empty, captain")).toBeVisible();
  const teamPage = page.url();

  const teamSession = async () => {
    await page.goto(teamPage);
    await page.getByRole("link", { name: "New session" }).click();
    await expect(page.getByLabel("Team").locator("option:checked")).toHaveText(team);
    const year = 2040 + Math.floor(Math.random() * 50);
    await page.getByLabel("Begin").fill(`${year}-06-15T18:00`);
    await page.getByLabel("Game").selectOption("Doubles");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("definition").filter({ hasText: team })).toBeVisible();
    return groupLink(page);
  };
  const link = await teamSession();
  const address = page.url();

  // Someone new sees what is taken, not by whom
  const friend = await anotherPerson(browser);
  await friend.goto(link);
  await expect(friend.getByRole("heading", { name: `${team} is looking for players` })).toBeVisible();
  const places = friend.getByRole("region", { name: "Doubles" }).getByRole("listitem");
  await expect(places).toHaveText(["Player", "TBD", "TBD", "Maybe you?"]);
  await expect(friend.getByText("Empty")).toBeHidden();
  await friend.getByRole("button", { name: "I’m in" }).click();
  await friend.getByLabel("Name").fill(name);
  await friend.getByLabel("Email").fill(email);
  await friend.getByRole("button", { name: "Email me a code" }).click();
  await friend.getByLabel("Code").fill(await readCode(email));
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText(`${name} (you): confirmed`, { exact: true })).toBeVisible();
  await expect(places).toHaveText(["Player", name, "TBD", "TBD"]);
  const hidden = "1 other player. Only the team sees names. On the team? Ask the captain to add you.";
  await expect(friend.getByRole("listitem").filter({ hasText: hidden })).toBeVisible();
  await expect(friend.getByText("Empty")).toBeHidden();
  await fits(friend);

  // The one who made the session gets an email, and adds them to the team
  await readMail("empty@example.com", new RegExp(`${name} said yes to your session for ${team}`));
  await page.goto(teamPage);
  await expect(page.getByRole("heading", { name: "New guests" })).toBeVisible();
  await page.goto(address);
  const waiting = page.getByRole("listitem").filter({ hasText: `${name}, guest: confirmed` });
  await expect(waiting.getByRole("button", { name: "Show names" })).toBeVisible();
  await fits(page);
  await waiting.getByRole("button", { name: "Add to the team" }).click();
  await expect(page.getByText(`${name}: confirmed`, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show names" })).toBeHidden();
  await friend.reload();
  await expect(friend.getByText("Empty: confirmed")).toBeVisible();
  await expect(friend.getByText("Only the team sees names")).toBeHidden();

  // On the team, the next link shows the names at once. Someone else is removed.
  const next = await teamSession();
  await friend.goto("/teams");
  await expect(friend.getByRole("link", { name: team })).toBeVisible();
  await friend.goto(next);
  await expect(friend.getByRole("heading", { name: "Empty is looking for players" })).toBeVisible();
  const gus = await anotherPerson(browser);
  await sampleUser(gus, "Gus");
  await gus.goto(next);
  await gus.getByRole("button", { name: "I’m in" }).click();
  await expect(gus.getByText("Gus (you): confirmed", { exact: true })).toBeVisible();
  await page.reload();
  const guest = page.getByRole("listitem").filter({ hasText: "Gus, guest: confirmed" });
  await guest.getByRole("button", { name: "Remove" }).click();
  await expect(guest).toBeHidden();
  await gus.goto("/");
  await gus.goto(next);
  await expect(gus.getByRole("heading", { name: "You can’t join with this link" })).toBeVisible();
});

test("someone who was added by name takes that place with the link", async ({ page, browser }) => {
  await newSession(page, "Doubles");
  await page.getByRole("button", { name: "Add confirmed name" }).click();
  await page.getByLabel("Name").fill("Gus");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Gus: confirmed")).toBeVisible();
  const link = await groupLink(page);

  const friend = await anotherPerson(browser);
  await sampleUser(friend, "Gus");
  await friend.goto(link);
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText("Empty added Gus already. Is that you?")).toBeVisible();
  await fits(friend);
  await friend.getByRole("button", { name: "Yes, that’s me" }).click();
  await expect(friend.getByText("Gus (you): confirmed")).toBeVisible();
  await expect(friend.getByRole("region", { name: "Doubles" }).getByRole("listitem")).toHaveText([
    "Empty",
    "Gus",
    "TBD",
    "TBD",
  ]);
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
  await expect(page.getByText("No sessions yet")).toBeVisible();

  // Another page
  const tabs = page.getByRole("navigation");
  letGo = await hold(page, "GET");
  await tabs.getByRole("link", { name: "Courts" }).click();
  await expect(tabs.getByRole("link", { name: "Courts" })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: "Calendar" })).not.toHaveAttribute("aria-current");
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

test("past sessions and long lists fit the screen", async ({ page }) => {
  await sampleUser(page, "Olive");
  await page.getByRole("link", { name: "Past" }).click();
  await expect(page.getByRole("link", { name: "Past" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Upcoming" })).not.toHaveAttribute("aria-current");
  await expect(main(page).getByRole("listitem")).toHaveCount(1);
  await expect(main(page).getByRole("listitem")).toContainText("Made-up Tennis Club");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Get started" })).toBeVisible();

  await sampleUser(page, "Large");
  await expect(main(page).getByRole("listitem")).toHaveCount(50);
  await fits(page);
});

test("the old addresses still lead somewhere", async ({ page, request }) => {
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(await (await request.get("/healthz")).text()).toBe("ok");
  await sampleUser(page, "Empty");
  for (const old of ["/reservations", "/reservations/new", "/reservations/some-id/edit"]) {
    await page.goto(old);
    await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
    await expect(page).toHaveURL("/");
  }
  expect((await request.post("/api/auth/sign-up/email", { data: {} })).status()).toBe(404);
});
