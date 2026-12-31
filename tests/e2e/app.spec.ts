import { createHmac } from "node:crypto";
import { whatsapp } from "../../playwright.config.ts";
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
  // Sign-in loads a new page. Before its styles are there, the bars of both screen sizes count as visible.
  await page.waitForLoadState();
};

const main = (page: Page) => page.getByRole("main");

const isPhone = () => test.info().project.name === "phone";
/** The links to all pages: always there on a large screen, and in a menu on a phone. */
async function pages(page: Page) {
  const nav = page.getByRole("navigation", { name: "Main" });
  if (isPhone()) await page.getByRole("button", { name: "Menu" }).click();
  await expect(nav).toBeVisible();
  return nav;
}
const goTo = async (page: Page, name: string) =>
  (await pages(page)).getByRole("link", { name, exact: true }).click();
const signOut = async (page: Page) => (await pages(page)).getByRole("button", { name: "Sign out" }).click();
/** Checks that this page, and no other, is marked as the one that is open. */
async function isOpen(page: Page, name: string) {
  const nav = await pages(page);
  await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
  await expect(nav.locator("[aria-current]")).toHaveCount(1);
  if (!isPhone()) return;
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
}
/** What the page of a session has at its top: the way back, and "Edit" for its maker. */
const top = (page: Page) => page.getByRole("navigation", { name: "Session" });
const goBack = (page: Page) => top(page).getByRole("link", { name: "Calendar" }).click();

/** Who plays and who does not, on the page of a session and on the pages of the links. */
const who = (page: Page, game: string) => page.getByRole("region", { name: game, exact: true });
/** The names in one of its lines, in order. */
const names = (page: Page, line: "Playing" | "Waitlist" | "No answer yet" | "Can’t make it") =>
  main(page).getByRole("list", { name: line, exact: true }).getByRole("listitem");
/** The small court of the session, which has its state as its name. */
const mark = (page: Page) => main(page).getByRole("img");
/** What a person can do on the page of a session. It stays at the bottom. */
const bar = (page: Page) => page.getByRole("region", { name: "What you can do" });
/** Opens what the maker or the captain can do about someone. */
const press = (page: Page, name: string) =>
  main(page)
    .getByRole("button", { name: `${name}: ` })
    .click();
const invite = (page: Page, how: string) =>
  bar(page)
    .getByRole("button", { name: "Invite", exact: true })
    .click()
    .then(() => bar(page).getByRole("button", { name: how }).click());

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
  await expect(page).toHaveTitle("Got a Court");
  const home = page.getByRole("link", { name: "Got a Court", exact: true });
  await expect(home).toBeVisible();
  await expect(home.locator("img"), "the logo loads").not.toHaveJSProperty("naturalWidth", 0);
  await page.getByRole("link", { name: "Set up a game" }).click();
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
  // They came to set up a game.
  await expect(page.getByRole("heading", { name: "New session" })).toBeVisible();
  await expect(page).toHaveURL("/schedules/new");
  await goTo(page, "Your account");
  await expect(page.getByLabel("Name")).toHaveValue("Nia");
  await goTo(page, "Calendar");
  await expect(page.getByText("No sessions yet")).toBeVisible();

  await signOut(page);
  await expect(page.getByRole("link", { name: "Set up a game" })).toBeVisible();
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

  await goTo(page, "Courts");
  await page.getByRole("link", { name: "New court" }).click();
  await page.getByLabel("Name").fill(court);
  await page.getByLabel("Address").fill("1 Made-up Road");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(main(page).getByRole("link", { name: court })).toBeVisible();

  // "New session" is in reach on every page.
  await page.getByRole("link", { name: "New session" }).click();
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
  await expect(names(page, "Playing")).toHaveText(["You"]);
  await expect(main(page).getByRole("link", { name: court })).toBeVisible();
  await expect(main(page)).toContainText("Court booked until 8:00");
  await expect(main(page)).toContainText("You booked the court.");
  await expect(main(page)).toContainText(/Sunday, Mar 4, 2035.*In \d+ (months|years)/);
  const way = await page.getByRole("link", { name: "Directions" }).getAttribute("href");
  expect(new URL(way!).searchParams.get("destination")).toBe(`${court}, 1 Made-up Road`);
  await fits(page);
  // One link back takes the place of the bar at the top. On a large screen, the one on the left stays.
  await expect(top(page).getByRole("link")).toHaveText(["Calendar", "Edit"]);
  await expect(page.getByRole("button", { name: "Menu" })).toBeHidden();
  if (!isPhone()) await isOpen(page, "Calendar");

  // A new time for the session does not move the booking, so the page shows both
  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page.getByLabel("Begin")).toHaveValue("2035-03-04T18:30");
  await isOpen(page, "Calendar");
  await expect(page.getByLabel("Booked until")).toHaveValue("2035-03-04T20:00");
  await page.getByLabel("Begin").fill("2035-03-04T19:00");
  await page.getByLabel("End (optional)").fill("2035-03-04T21:00");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("7:00");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("9:00");
  await expect(main(page)).toContainText("Court booked 6:30");

  await goBack(page);
  const session = main(page).getByRole("listitem").filter({ hasText: court });
  await expect(session).toContainText("Mar 4, 2035");
  await expect(session.getByRole("img", { name: "Court booked, 1 of 2 players" })).toBeVisible();

  page.on("dialog", (dialog) => dialog.accept());
  await session.getByRole("link").first().click();
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
  await expect(session).toBeHidden();

  await goTo(page, "Courts");
  await main(page).getByRole("link", { name: court }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Courts" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: court })).toBeHidden();
});

/** The outline of a small court. */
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

test("a day in the weeks leads to a new session, then to that session in the list", async ({ page }) => {
  await sampleUser(page, "Empty");
  // This week, and the two after it
  const weeks = page.getByRole("table");
  await expect(weeks.getByRole("cell")).toHaveCount(21);
  await expect(weeks.locator('[aria-current="date"]')).toHaveCount(1);

  // Both days are always in the three weeks. Each screen size has its own.
  const begin = await fieldValue(page, test.info().project.name === "phone" ? 5 : 6, "18:00");
  await weeks.locator(`a[href$="day=${begin.slice(0, 10)}"]`).click();
  await expect(page.getByLabel("Begin")).toHaveValue(begin);
  await page.getByLabel("Game").selectOption("Singles");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(names(page, "Playing")).toHaveText(["You"]);
  await expect(mark(page)).toHaveAccessibleName("Needs a court, 1 of 2 players");
  await outlineIs(mark(page), "dotted");
  await expect(page.getByText("No court yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Add a court" })).toBeVisible();
  const way = page.getByRole("table", { name: "The week of the session" });
  await expect(way.locator('[aria-current="date"]')).toContainText("Today");
  await expect(way.getByRole("cell").filter({ has: page.getByRole("img") })).toContainText(
    String(Number(begin.slice(8, 10))),
  );

  // A second one on the same day, later, as a walk-on
  await goBack(page);
  await page.getByRole("link", { name: "New session", exact: true }).click();
  await page.getByLabel("Begin").fill(begin.replace("18:00", "20:00"));
  await page.getByLabel("Game").selectOption("Doubles");
  await page.getByRole("button", { name: "Walk-on" }).click();
  await page.getByLabel("Which court").selectOption("Golden Gate Park");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(main(page).getByRole("link", { name: "Golden Gate Park" })).toBeVisible();
  await expect(main(page).getByText("Walk-on", { exact: true })).toBeVisible();
  await outlineIs(mark(page), "dashed");

  const date = new Date(begin).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  await goBack(page);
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
  await expect(main(page)).toContainText("Court booked until 7:30");
  await outlineIs(mark(page), "solid");
  await goBack(page);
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
  await expect(names(page, "Playing").first()).toHaveText("Olive");
  await expect(page.getByText("Olive organizes and booked the court.")).toBeVisible();
  // In reach without scrolling, also on a phone
  await expect(bar(page).getByRole("button").first()).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("link", { name: "Edit" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Delete" })).toBeHidden();
  // The other screen size can be first.
  const confirm = page.getByRole("button", { name: "I’m in" });
  if (await confirm.isVisible()) {
    const letGo = await hold(page, "POST");
    await confirm.click();
    await expect(page.getByText("You’re in")).toBeVisible();
    await expect(confirm).toBeHidden();
    await letGo("go");
    await reloadUntil(page, () => expect(page.getByText("You’re in")).toBeVisible({ timeout: 1000 }));
  }
  await expect(page.getByText("You’re in")).toBeVisible();

  const address = page.url();
  await page.goto(`${address}/edit`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

  await signOut(page);
  await expect(page.getByRole("link", { name: "Set up a game" })).toBeVisible();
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
  await expect(bar(page).getByRole("button", { name: "Invite" })).toBeVisible();
}

async function inviteFriend(page: Page, name: string, email: string) {
  await invite(page, "Email a friend");
  await page.getByLabel("Friend’s name").fill(name);
  await page.getByLabel("Friend’s email").fill(email);
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByLabel("Friend’s name")).toBeHidden();
  await expect(main(page).getByRole("button", { name })).toBeVisible();
}

async function addName(page: Page, name: string) {
  await invite(page, "Add someone who said yes");
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByLabel("Name")).toBeHidden();
}

test("a friend answers an invite without an account", async ({ page, browser }) => {
  const email = `${unique("lee")}@example.com`;
  await newSession(page, "Doubles");
  const playing = names(page, "Playing");
  await expect(playing).toHaveText(["You"]);
  await expect(bar(page)).toContainText("3 places open");

  await invite(page, "Add someone who said yes");
  await page.getByLabel("Name").fill("Visit spam.example");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("A name can't have a web address in it.");
  await page.getByLabel("Name").fill("Alice");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(playing).toHaveText(["You", "Alice"]);

  await invite(page, "Email a friend");
  await page.getByRole("button", { name: "Phone" }).click();
  await expect(page.getByText("Phone invites are coming soon")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send invite" })).toBeHidden();
  await page.getByRole("button", { name: "Cancel" }).click();

  await inviteFriend(page, "Lee", email);
  await expect(playing).toHaveText(["You", "Alice"]);
  await expect(names(page, "No answer yet")).toHaveText(["Lee"]);
  await press(page, "Lee");
  await expect(bar(page).getByText(email)).toBeVisible();
  await expect(bar(page).getByRole("button", { name: "Send again" })).toBeVisible();
  await fits(page);
  await bar(page).getByRole("button", { name: "Close" }).click();
  await expect(bar(page)).toContainText("1 place open");

  const friend = await anotherPerson(browser);
  await friend.goto(await readLink(email));
  await expect(friend.getByRole("heading", { name: "Empty invited you to play doubles" })).toBeVisible();
  await expect(names(friend, "Playing")).toHaveText(["Empty", "Alice"]);
  await expect(who(friend, "Doubles")).toContainText("Doubles, 2 places open");
  await expect(mark(friend)).toHaveAccessibleName("Needs a court, 2 of 4 players");
  await outlineIs(mark(friend), "dotted");
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText("You’re in")).toBeVisible();
  await expect(names(friend, "Playing")).toHaveText(["Empty", "Alice", "You"]);
  await expect(mark(friend)).toHaveAccessibleName("Needs a court, 3 of 4 players");
  await expect(friend.getByRole("link", { name: "Sign in to see your calendar" })).toBeVisible();
  await fits(friend);

  await friend.reload();
  await friend.getByRole("button", { name: "Can’t make it" }).click();
  await expect(friend.getByText("You can’t make it")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Lee: can’t make it" })).toBeVisible();
});

test("the next one waits when it is full, and moves up when someone leaves", async ({ page, browser }) => {
  const email = `${unique("lee")}@example.com`;
  page.on("dialog", (dialog) => dialog.accept());
  await newSession(page, "Singles");
  await addName(page, "Ana");
  await expect(bar(page)).toContainText("Everyone’s in");
  await inviteFriend(page, "Lee", email);

  const friend = await anotherPerson(browser);
  const link = await readLink(email);
  await friend.goto(link);
  await friend.getByRole("button", { name: "Join the waitlist" }).click();
  await expect(friend.getByText("You are number 1 on the waitlist")).toBeVisible();

  await press(page, "Ana");
  await bar(page).getByRole("button", { name: "Remove" }).click();
  await expect(names(page, "Playing")).toHaveText(["You", "Lee"]);
  await friend.reload();
  await expect(friend.getByText("You’re in")).toBeVisible();
  // The email about it has a link of its own.
  await readMail(email, /off the waitlist/);
  const second = await readLink(email);
  expect(second).not.toBe(link);
  await friend.goto(second);
  await expect(friend.getByText("You’re in")).toBeVisible();

  await press(page, "Lee");
  await bar(page).getByRole("button", { name: "Remove" }).click();
  await expect(names(page, "Playing")).toHaveText(["You"]);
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
  await expect(friend.getByRole("button", { name: "Invite" })).toBeHidden();
  await expect(friend.getByText("gus@example.com")).toBeHidden();
  await expect(names(friend, "Playing")).toHaveText(["Empty"]);
  await expect(who(friend, "Singles or doubles")).toContainText("1 place open");
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText("You’re in")).toBeVisible();
  await friend.getByRole("button", { name: "Can’t make it" }).click();
  await expect(friend.getByText("You can’t make it")).toBeVisible();
  await expect(friend.getByRole("button", { name: "I’m in" })).toBeVisible();
});

test("the names show an answer at once, as they stay", async ({ page, browser }) => {
  await newSession(page, "Doubles");
  await inviteFriend(page, "Gus", "gus@example.com");
  await inviteFriend(page, "Zoe", `${unique("zoe")}@example.com`);

  const friend = await anotherPerson(browser);
  await sampleUser(friend, "Gus");
  await friend.goto(page.url());
  const answers = [
    ["Can’t make it", "You can’t make it", ["Empty"], "3 places open"],
    ["I’m in", "You’re in", ["Empty", "You"], "2 places open"],
    ["Can’t make it", "You can’t make it", ["Empty"], "3 places open"],
  ] as const;
  await expect(names(friend, "Playing")).toHaveText(["Empty"]);
  for (const [button, title, playing, room] of answers) {
    const shows = async (options?: { timeout: number }) => {
      await expect(names(friend, "Playing")).toHaveText([...playing], options);
      await expect(names(friend, "No answer yet")).toHaveText(["Zoe"], options);
      await expect(who(friend, "Doubles")).toContainText(room, options);
      await expect(bar(friend)).toContainText(title, options);
    };
    const letGo = await hold(friend, "POST");
    await bar(friend).getByRole("button", { name: button }).click();
    // Before the server has it, and after
    await shows();
    await letGo("go");
    await reloadUntil(friend, () => shows({ timeout: 1000 }));
  }
});

const boxOf = async (part: Locator) => {
  const { x, y, width, height } = (await part.boundingBox())!;
  return { left: x, top: y, right: x + width, bottom: y + height };
};
const scrollToEnd = (page: Page) =>
  page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

test("the page of a session opens the week into the session, with the answer in reach", async ({ page }) => {
  await newSession(page, "Doubles");
  const screen = page.viewportSize()!;
  const week = page.getByRole("table", { name: "The week of the session" });
  await expect(mark(page)).toHaveAccessibleName("Needs a court, 1 of 4 players");
  await expect(week.getByRole("cell").filter({ has: page.getByRole("img") })).toHaveCount(1);

  // One column at every size, and all of it in sight without scrolling
  const parts = [
    top(page),
    week,
    page.getByRole("heading", { level: 1 }),
    page.getByText("No court yet"),
    who(page, "Doubles"),
    bar(page),
  ];
  const boxes = await Promise.all(parts.map(boxOf));
  for (const [index, below] of boxes.slice(1).entries())
    expect(boxes[index]!.bottom, `part ${index} is above the next`).toBeLessThanOrEqual(below.top);
  expect((await boxOf(mark(page))).bottom).toBeLessThanOrEqual(boxes[1]!.bottom);
  expect(boxes[0]!.top).toBe(0);
  const answer = boxes.at(-1)!;
  expect(answer.bottom).toBeCloseTo(screen.height, 0);
  const left = isPhone() ? 0 : (await boxOf(page.getByRole("navigation", { name: "Main" }))).right;
  expect(answer.right, "its line goes to the side").toBeCloseTo(screen.width, 0);
  expect(answer.left, "and begins at the other, or next to the bar on the left").toBeCloseTo(left, -2);
  const button = await boxOf(bar(page).getByRole("button", { name: "Invite" }));
  expect(button.right, "its button ends where the column ends").toBeCloseTo(boxes[1]!.right, 0);

  // The way back and the answer stay in place on a low screen
  await page.setViewportSize({ width: screen.width, height: 400 });
  await scrollToEnd(page);
  await expect(week).not.toBeInViewport();
  expect((await boxOf(parts[0]!)).top).toBe(0);
  expect((await boxOf(bar(page))).bottom).toBeCloseTo(400, 0);
  expect((await boxOf(who(page, "Doubles"))).bottom).toBeLessThanOrEqual((await boxOf(bar(page))).top);
});

test("the calendar scrolls away with the list, and a button brings it back", async ({ page }) => {
  await sampleUser(page, "Large");
  const weeks = page.getByRole("table");
  const back = page.getByRole("button", { name: "Calendar" });
  const items = main(page).getByRole("listitem");
  await expect(items).toHaveCount(50);
  await expect(weeks.locator('[aria-current="date"]')).toHaveCount(1);
  await expect(back).toBeHidden();
  await scrollToEnd(page);
  await expect(items.last()).toBeInViewport({ ratio: 1 });
  await expect(weeks).not.toBeInViewport();
  await expect(back).toBeInViewport({ ratio: 1 });
  expect((await boxOf(items.last())).bottom, "the button covers nothing").toBeLessThanOrEqual(
    (await boxOf(back)).top,
  );
  const stays = [
    page.getByRole("link", { name: "Got a Court" }),
    page.getByRole("link", { name: "New session", exact: true }),
    page.getByRole("button", { name: isPhone() ? "Menu" : "Sign out" }),
  ];
  for (const part of stays) await expect(part).toBeInViewport({ ratio: 1 });
  await fits(page);

  await back.click();
  await expect(weeks).toBeInViewport({ ratio: 1 });
  await expect(back).toBeHidden();

  // A day leads to its session, and nothing covers it. After the way back, the same day does it again.
  const day = weeks.locator('a[href*="#"]').last();
  const id = (await day.getAttribute("href"))!.split("#")[1]!;
  const chosen = page.locator(`[id="${id}"]`);
  const barEnds = isPhone() ? (await boxOf(page.getByRole("banner"))).bottom : 0;
  for (let press = 1; press <= 2; press++) {
    await day.click();
    await expect(chosen).toBeInViewport({ ratio: 1 });
    await expect(weeks).not.toBeInViewport();
    expect((await boxOf(chosen)).top).toBeGreaterThanOrEqual(barEnds);
    await back.click();
    await expect(weeks).toBeInViewport({ ratio: 1 });
    await expect(page).toHaveURL("/");
  }

  // A session has the same width as the list.
  const list = await boxOf(main(page).getByRole("list"));
  await items.nth(20).getByRole("link").first().click();
  await expect(bar(page)).toBeVisible();
  const column = await boxOf(main(page).getByRole("region", { name: /^(Singles|Doubles)/ }));
  expect([column.left, column.right]).toEqual([list.left, list.right]);

  // On a low screen, the page needs the room of the bar at the top.
  if (!isPhone()) return;
  await page.goBack();
  await expect(items).toHaveCount(50);
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 400 });
  await scrollToEnd(page);
  await expect(page.getByRole("banner")).not.toBeInViewport();
});

test("the menu closes with a press next to it", async ({ page }) => {
  test.skip(!isPhone(), "a large screen has no menu");
  await sampleUser(page, "Empty");
  const nav = await pages(page);
  await expect(nav.getByRole("link")).toHaveText([
    "Calendar",
    "Past sessions",
    "Teams",
    "Courts",
    "Your account",
  ]);
  await fits(page);
  const { bottom } = await boxOf(nav);
  await page.mouse.click(20, bottom + 40);
  await expect(nav).toBeHidden();
});

type Move = { part: "ball" | "link"; said: number; game: string };
/** Notes each part of the picture that moves, with what the picture shows when it starts. */
const noteMoves = (page: Page) =>
  page.addInitScript(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...how) {
      const { dataset } = document.documentElement;
      const picture = this.parentElement!;
      const answers = [...picture.querySelectorAll("[data-answer]")];
      const move = {
        part: this.matches("[data-ball]") ? "ball" : "link",
        said: answers.filter((answer) => Number(getComputedStyle(answer).opacity) > 0).length,
        game: picture.querySelector("p")!.textContent,
      };
      dataset.moves = JSON.stringify([...JSON.parse(dataset.moves ?? "[]"), move]);
      return animate.apply(this, how);
    };
  });
const moves = (page: Page) =>
  page.evaluate(() => JSON.parse(document.documentElement.dataset.moves ?? "[]") as Move[]);
/** Each yes shows before its ball leaves, and the game counts it only after that. */
const balls: Move[] = [
  { part: "ball", said: 1, game: "Doubles: 1 of 4" },
  { part: "ball", said: 2, game: "Doubles: 2 of 4" },
  { part: "ball", said: 3, game: "Doubles: 3 of 4" },
  { part: "ball", said: 4, game: "Full" },
];

test("a visitor sees how it works, for the kind of game that they choose", async ({ page }) => {
  await noteMoves(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Got a court?" })).toBeVisible();
  const picture = main(page).getByRole("img", { name: /^One link goes to/ });
  // It moves, up to the one who gets no place.
  await expect(picture).toContainText("Doubles: 1 of 4");
  await expect(picture).toContainText("Full. Zoe’s on the waitlist", { timeout: 15_000 });
  const link: Move = { part: "link", said: 0, game: "Doubles: 1 of 4" };
  expect(await moves(page)).toEqual([link, link, link, ...balls]);

  const league = page.getByRole("button", { name: "Flex league" });
  await league.click();
  await expect(league).toHaveAttribute("aria-pressed", "true");
  await expect(main(page)).toContainText("Send your open time to everyone you still have to play.");
  await expect(picture).toContainText("Singles: 1 of 2");
  await expect(picture).toContainText("Full. Sam’s on the waitlist", { timeout: 10_000 });
  await fits(page);
  // The choice stays.
  await expect(picture).toContainText("Singles: 1 of 2");
  await expect(league).toHaveAttribute("aria-pressed", "true");
});

test("only the ball moves for a visitor who wants less motion", async ({ page }) => {
  await noteMoves(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const picture = main(page).getByRole("img", { name: /^One link goes to/ });
  await expect(picture).toContainText("Doubles: 1 of 4");
  await expect(picture).toContainText("Doubles: 2 of 4");
  await expect(picture).toContainText("Full. Zoe’s on the waitlist", { timeout: 15_000 });
  expect(await moves(page)).toEqual(balls);
});

/** Empty makes a link for a group on the open session. */
async function groupLink(page: Page) {
  await invite(page, "Share a link with a group");
  const link = page.getByLabel("Link", { exact: true });
  await expect(link).toHaveValue(/\/join#[\w-]{22}$/);
  return link.inputValue();
}

test("a group joins with one link: someone new, then someone with an account", async ({ page, browser }) => {
  const email = `${unique("nia")}@example.com`;
  page.on("dialog", (dialog) => dialog.accept());
  await newSession(page, "Singles");
  const link = await groupLink(page);
  await expect(page.getByRole("button", { name: "Share a link with a group" })).toBeHidden();
  await fits(page);

  const friend = await anotherPerson(browser);
  await friend.goto(link);
  await expect(friend).toHaveTitle("You’re invited to play tennis");
  await expect(friend.getByRole("heading", { name: "Empty is looking for players" })).toBeVisible();
  await expect(names(friend, "Playing")).toHaveText(["Empty"]);
  await friend.getByRole("button", { name: "I’m in" }).click();
  await friend.getByLabel("Name").fill("Nia");
  await friend.getByLabel("Email").fill(email);
  await friend.getByRole("button", { name: "Email me a code" }).click();
  await friend.getByLabel("Code").fill(await readCode(email));
  await fits(friend);
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText("You’re in")).toBeVisible();
  await expect(friend.getByRole("button", { name: "Invite" })).toBeHidden();
  await friend.getByRole("button", { name: "Can’t make it" }).click();
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText("You’re in")).toBeVisible();

  // The link leads to the session from now on
  await friend.goto("/");
  await goTo(friend, "Your account");
  await expect(friend.getByLabel("Name")).toHaveValue("Nia");
  await friend.goto(link);
  await expect(friend.getByText("You’re in")).toBeVisible();

  // Someone who is signed in needs one press. It is full, so they wait.
  const gus = await anotherPerson(browser);
  await sampleUser(gus, "Gus");
  await gus.goto(link);
  await gus.getByRole("button", { name: "Join the waitlist" }).click();
  await expect(gus.getByText("First on the waitlist")).toBeVisible();

  // Another day, the page no longer has the link, so it makes one more. The first one still works.
  await page.reload();
  const waits = page.getByRole("button", { name: "Gus: number 1 on the waitlist" });
  await expect(waits).toBeVisible();
  await expect(page.getByLabel("Link")).toBeHidden();
  await invite(page, "Share the link");
  await expect(page.getByLabel("Link")).toHaveValue(/\/join#[\w-]{22}$/);
  const second = await page.getByLabel("Link").inputValue();
  expect(second).not.toBe(link);
  const visitor = await anotherPerson(browser);
  for (const each of [link, second]) {
    await visitor.goto("/healthz");
    await visitor.goto(each);
    await expect(visitor.getByRole("button", { name: "Join the waitlist" })).toBeVisible();
  }

  await waits.click();
  await bar(page).getByRole("button", { name: "Remove" }).click();
  await expect(waits).toBeHidden();
  await gus.goto("/");
  await gus.goto(link);
  await expect(gus.getByRole("heading", { name: "You can’t join with this link" })).toBeVisible();

  await invite(page, "Turn off the link");
  await expect(page.getByRole("button", { name: "Share a link with a group" })).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
});

test("a guest of a team sees no names until someone shows them", async ({ page, browser }) => {
  const team = unique("Aces");
  const name = unique("Nia");
  const email = `${name}@example.com`;
  page.on("dialog", (dialog) => dialog.accept());

  await sampleUser(page, "Empty");
  await goTo(page, "Teams");
  await page.getByRole("link", { name: "New team" }).click();
  await page.getByLabel("Name").fill(team);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: team })).toBeVisible();
  await expect(page.getByText("Empty, captain")).toBeVisible();
  const teamPage = page.url();

  const teamSession = async () => {
    await page.goto(teamPage);
    await page.getByRole("link", { name: "New team session" }).click();
    await expect(page.getByLabel("Team").locator("option:checked")).toHaveText(team);
    const year = 2040 + Math.floor(Math.random() * 50);
    await page.getByLabel("Begin").fill(`${year}-06-15T18:00`);
    await page.getByLabel("Game").selectOption("Doubles");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(`For ${team}.`)).toBeVisible();
    return groupLink(page);
  };
  const link = await teamSession();
  const address = page.url();

  // Someone new sees what is taken, not by whom
  const friend = await anotherPerson(browser);
  await friend.goto(link);
  await expect(friend.getByRole("heading", { name: `${team} is looking for players` })).toBeVisible();
  await expect(names(friend, "Playing")).toHaveText(["Player"]);
  await expect(who(friend, "Doubles")).toContainText("3 places open");
  await expect(friend.getByText("Empty")).toBeHidden();
  await friend.getByRole("button", { name: "I’m in" }).click();
  await friend.getByLabel("Name").fill(name);
  await friend.getByLabel("Email").fill(email);
  await friend.getByRole("button", { name: "Email me a code" }).click();
  await friend.getByLabel("Code").fill(await readCode(email));
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText("You’re in")).toBeVisible();
  await expect(mark(friend)).toHaveAccessibleName("Needs a court, 2 of 4 players");
  const hidden = "1 other player. Only the team sees names. On the team? Ask the captain to add you.";
  await expect(friend.getByText(hidden)).toBeVisible();
  await expect(friend.getByText("Empty")).toBeHidden();
  await fits(friend);

  // The one who made the session gets an email, and adds them to the team
  await readMail("empty@example.com", new RegExp(`${name} said yes to your session for ${team}`));
  await page.goto(teamPage);
  await expect(page.getByRole("heading", { name: "New guests" })).toBeVisible();
  await page.goto(address);
  await expect(bar(page)).toContainText(`${name} is new. On your team?`);
  await expect(bar(page).getByRole("button", { name: "Show names" })).toBeVisible();
  await expect(names(page, "Playing")).toHaveText(["You", `${name} (guest)`]);
  await fits(page);
  await bar(page).getByRole("button", { name: "Add to the team" }).click();
  await expect(names(page, "Playing")).toHaveText(["You", name]);
  await expect(page.getByRole("button", { name: "Show names" })).toBeHidden();
  await friend.reload();
  await expect(names(friend, "Playing")).toHaveText(["Empty", "You"]);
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
  await expect(gus.getByText("You’re in")).toBeVisible();
  await page.reload();
  await press(page, "Gus");
  await expect(bar(page).getByRole("heading", { name: "Gus, guest" })).toBeVisible();
  await bar(page).getByRole("button", { name: "Remove" }).click();
  await expect(names(page, "Playing")).toHaveText(["You"]);
  await gus.goto("/");
  await gus.goto(next);
  await expect(gus.getByRole("heading", { name: "You can’t join with this link" })).toBeVisible();
});

/** Someone's phone: sends a message as Meta passes it on, and gives what the app wrote back. */
function chat(page: Page, name: string) {
  const phone = `1415555${String(Math.floor(Math.random() * 10_000)).padStart(4, "0")}`;
  type Message = {
    to: string;
    text?: { body: string };
    interactive?: { body: { text: string }; action: { buttons: { reply: { id: string; title: string } }[] } };
  };
  const received = async () => {
    const all = (await (await fetch(process.env.MAILBOX_URL!)).json()) as Message[];
    return all
      .filter(({ to }) => to === phone)
      .map(({ text, interactive }) => ({
        text: text?.body ?? interactive?.body.text ?? "",
        button: interactive?.action.buttons[0]?.reply,
      }));
  };
  const send = async (content: object) => {
    const message = { from: phone, id: unique("wamid"), timestamp: "0", ...content };
    const value = {
      metadata: { phone_number_id: whatsapp.numberId },
      contacts: [{ profile: { name }, wa_id: phone }],
      messages: [message],
    };
    const data = JSON.stringify({ entry: [{ changes: [{ field: "messages", value }] }] });
    const signature = `sha256=${createHmac("sha256", whatsapp.appSecret).update(data).digest("hex")}`;
    const headers = { "content-type": "application/json", "x-hub-signature-256": signature };
    const answer = await page.request.post("/api/whatsapp", { data: Buffer.from(data), headers });
    expect(answer.status()).toBe(200);
    return (await received()).at(-1)!;
  };
  return {
    phone,
    received,
    write: (body: string) => send({ type: "text", text: { body } }),
    press: (button: { id: string; title: string }) =>
      send({ type: "interactive", interactive: { type: "button_reply", button_reply: button } }),
  };
}

test("someone answers on WhatsApp, and sees names after the yes", async ({ page }) => {
  const team = unique("Volleys");
  await sampleUser(page, "Empty");
  await page.goto("/teams/new");
  await page.getByLabel("Name").fill(team);
  await page.getByRole("button", { name: "Save" }).click();

  // The captain knows Ana's number
  const ana = chat(page, "Ana on WhatsApp");
  await page.getByRole("button", { name: "Add phone number" }).click();
  await page.getByLabel("Name").fill("Ana");
  await page.getByLabel("Phone number").fill("555-0100");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Check the number.");
  await page.getByLabel("Phone number").fill(`(${ana.phone.slice(1, 4)}) ${ana.phone.slice(4)}`);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Ana, on WhatsApp")).toBeVisible();
  await fits(page);

  await page.getByRole("link", { name: "New team session" }).click();
  await page.getByLabel("Begin").fill(`${2040 + Math.floor(Math.random() * 50)}-06-15T18:00`);
  await page.getByLabel("Game").selectOption("Doubles");
  await page.getByRole("button", { name: "Save" }).click();
  await groupLink(page);
  await fits(page);
  const link = new URL(await page.getByLabel("WhatsApp link").inputValue());
  expect(link.href).toContain(`https://wa.me/${whatsapp.number}?`);
  const typed = link.searchParams.get("text")!;

  const first = await ana.write(typed);
  expect(first.text).toContain("You’re in.");
  expect(first.text).toContain("Doubles: Empty, Ana, TBD, TBD");

  // Nobody knows Nia yet
  const nia = chat(page, "Nia");
  const waits = await nia.write(typed);
  expect(waits.text).toContain("Doubles: Player, Player, Nia, TBD");
  expect(waits.text).toContain("Ask the captain to add you.");
  await page.reload();
  await expect(bar(page)).toContainText("Nia is new. On your team?");
  await expect(bar(page)).toContainText(nia.phone.slice(-4));
  await fits(page);
  await press(page, "Nia");
  await expect(bar(page).getByRole("heading", { name: "Nia, guest" })).toBeVisible();
  await expect(bar(page)).toContainText(nia.phone.slice(-4));
  await bar(page).getByRole("button", { name: "Show names" }).click();
  // The number stays, because the captain can still add Nia to the team.
  await expect(bar(page).getByRole("heading", { name: "Nia", exact: true })).toBeVisible();
  await expect(bar(page)).toContainText(nia.phone.slice(-4));
  await expect(bar(page).getByRole("button", { name: "Add to the team" })).toBeVisible();
  await expect(names(page, "Playing")).toHaveText(["You", "Ana", "Nia"]);
  await expect(async () => {
    const { text } = (await nia.received()).at(-1)!;
    expect(text).toContain("You can see who plays now.");
    expect(text).toContain("Doubles: Empty, Ana, Nia, TBD");
  }).toPass();

  const out = await nia.press(waits.button!);
  expect(out.text).toContain("OK, you’re out.");
  expect(out.button!.title).toBe("I’m in");
  await page.reload();
  await expect(names(page, "Can’t make it")).toHaveText(["Nia"]);
});

test("nobody but Meta can send an answer for someone", async ({ request }) => {
  const headers = { "content-type": "application/json", "x-hub-signature-256": "sha256=wrong" };
  const answer = await request.post("/api/whatsapp", { data: { entry: [] }, headers });
  expect(answer.status()).toBe(403);
});

test("someone who was added by name takes that place with the link", async ({ page, browser }) => {
  await newSession(page, "Doubles");
  await addName(page, "Gus");
  const link = await groupLink(page);

  const friend = await anotherPerson(browser);
  await sampleUser(friend, "Gus");
  await friend.goto(link);
  await friend.getByRole("button", { name: "I’m in" }).click();
  await expect(friend.getByText("Empty added Gus already. Is that you?")).toBeVisible();
  await fits(friend);
  await friend.getByRole("button", { name: "Yes, that’s me" }).click();
  await expect(friend.getByText("You’re in")).toBeVisible();
  await expect(names(friend, "Playing")).toHaveText(["Empty", "You"]);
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
  letGo = await hold(page, "GET");
  await goTo(page, "Courts");
  await isOpen(page, "Courts");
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
  await goTo(page, "Past sessions");
  await expect(page.getByRole("heading", { name: "Past sessions" })).toBeVisible();
  await isOpen(page, "Past sessions");
  await expect(main(page).getByRole("listitem")).toHaveCount(1);
  await expect(main(page).getByRole("listitem")).toContainText("Made-up Tennis Club");
  await signOut(page);
  await expect(page.getByRole("link", { name: "Set up a game" })).toBeVisible();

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
