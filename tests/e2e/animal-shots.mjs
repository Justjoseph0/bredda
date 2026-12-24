// Phone screenshots (360x640) of a female's page in every state, a male's page, the list and Today, for
// looking at, not checking: tests/e2e/.output/shot-animal-*.png. "-screen" is what fits on the
// phone without scrolling; "-full" is the whole page.
import { chromium } from "playwright";
import { BASE, OUT, SMALL_PHONE, TODAY, addDays, connectDb, makeEvent, makeJob, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const ctx = await newContext(b, { ...SMALL_PHONE, timezoneId: "Africa/Lagos" }, { ip: "10.49.0.1" });
const p = await ctx.newPage();
p.setDefaultTimeout(15000);

async function shot(name, { full = true } = {}) {
  await p.waitForLoadState("networkidle");
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/shot-animal-${name}-screen.png` });
  if (full) await p.screenshot({ path: `${OUT}/shot-animal-${name}-full.png`, fullPage: true });
  check(true, `shot-animal-${name}`);
}

const number = phone("482");
await signUp(p, number, "3579");
const digits = `+234${number.replace(/\D/g, "").slice(1)}`;
const { rows } = await db.query(`SELECT id FROM "User" WHERE phone=$1`, [digits]);
const userId = rows[0].id;

/** Adds an animal through the form, as a farmer would, and returns where the app went. */
async function addThroughForm({ name, tag, sex = "FEMALE" }) {
  await p.goto(`${BASE}/animals/new`);
  await p.check(`input[name=type][value=PIG]`, { force: true });
  await p.check(`input[name=sex][value=${sex}]`, { force: true });
  await p.fill("#name", name);
  if (tag) await p.fill("#tagNumber", tag);
  await p.check("input[name=ageMode][value=age]", { force: true });
  await p.fill("#ageYears", "2");
  await p.click("button[type=submit]");
  await p.waitForURL((u) => u.pathname !== "/animals/new");
  const r = await db.query(`SELECT id FROM "Animal" WHERE name=$1 AND "userId"=$2`, [name, userId]);
  return r.rows[0].id;
}

// A male first, so "Pick a date" offers "Which male?".
const boar = await addThroughForm({ name: "Big Boar", tag: "B1", sex: "MALE" });
check(p.url() === `${BASE}/animals`, "a new male goes back to the list", p.url());

// 1. Straight after adding a female: her page, asking when she was crossed.
const mama = await addThroughForm({ name: "Mama Pig", tag: "014" });
check(p.url() === `${BASE}/animals/${mama}`, "a new female opens on her page", p.url());
await shot("1-after-adding-female");

await p.getByRole("button", { name: "Pick a date" }).click();
await shot("2-not-crossed-pick-a-date", { full: false });
await p.getByRole("button", { name: "Cancel" }).click();

await p.getByRole("button", { name: "I don’t know the date" }).click();
await shot("2b-not-crossed-dont-know-the-date", { full: false });
await p.getByRole("button", { name: "I know the date" }).click();

await p.locator("summary", { hasText: "Something else happened" }).click();
await shot("3-not-crossed-something-else-open");

// Tap Today: saved, with Undo, and her next job.
await p.reload();
await p.getByRole("button", { name: "Today", exact: true }).click();
await p.getByRole("status").filter({ hasText: "Saved" }).waitFor();
await shot("4-crossed-today-with-undo");

// "She's on heat now" on another female.
const ada = await addThroughForm({ name: "Adaeze", tag: "21" });
await p.getByRole("button", { name: "She’s on heat now" }).click();
await p.getByRole("status").filter({ hasText: "Saved" }).waitFor();
await shot("5-on-heat-now-saved");

/** A female made straight in the database, with her events and jobs. */
async function female(name, tag, events, jobs) {
  const id = `e2e_animal_${Math.random().toString(16).slice(2, 14)}`;
  await db.query(
    `INSERT INTO "Animal" (id, "userId", name, "tagNumber", type, sex, "dateOfBirth", "updatedAt")
     VALUES ($1, $2, $3, $4, 'PIG', 'FEMALE', '2024-03-12', now())`,
    [id, userId, name, tag],
  );
  for (const [type, days] of events) await makeEvent(db, id, type, addDays(TODAY, days));
  // Jobs done long ago were done on their day, not today.
  for (const [type, days, opts] of jobs) {
    const done = opts?.status === "DONE" ? { completedAt: new Date(`${addDays(TODAY, days)}T09:00:00Z`) } : {};
    await makeJob(db, id, type, addDays(TODAY, days), { ...opts, ...done });
  }
  return id;
}
const done_ = { status: "DONE" };

// Crossed 5 days ago: next job in 16 days.
const c5 = await female("Ngozi", "33", [["SERVED", -5]], [["HEAT_CHECK", 16], ["PREGNANCY_CHECK", 23], ["BIRTH_DUE", 102]]);
await p.goto(`${BASE}/animals/${c5}`);
await shot("6-crossed-waiting");

// Crossed 21 days ago: "Check for heat" is due today.
const c21 = await female("Big Mama Chioma", "A-1027", [["SERVED", -21]], [["HEAT_CHECK", 0], ["PREGNANCY_CHECK", 7], ["BIRTH_DUE", 86]]);
await p.goto(`${BASE}/animals/${c21}`);
await shot("7-crossed-job-due-long-name");

// Pregnant, 40 days in.
const preg = await female("Blessing", "7", [["SERVED", -40], ["PREGNANCY_CONFIRMED", -12]], [["HEAT_CHECK", -19, done_], ["PREGNANCY_CHECK", -12, done_], ["BIRTH_DUE", 67]]);
await p.goto(`${BASE}/animals/${preg}`);
await shot("8-pregnant");

// Due soon: birth in 5 days, "Get ready for birth" 2 days late.
const soon = await female("Ifeoma", "45", [["SERVED", -109], ["PREGNANCY_CONFIRMED", -81]], [["HEAT_CHECK", -88, done_], ["PREGNANCY_CHECK", -81, done_], ["BIRTH_DUE", -2]]);
await p.goto(`${BASE}/animals/${soon}`);
await shot("9-due-soon");

// Birth passed 3 days ago: "Has she given birth?"
const late = await female("Amaka", "52", [["SERVED", -117], ["PREGNANCY_CONFIRMED", -89]], [["HEAT_CHECK", -96, done_], ["PREGNANCY_CHECK", -89, done_], ["BIRTH_DUE", -10]]);
await p.goto(`${BASE}/animals/${late}`);
await shot("10-birth-passed");
await p.getByRole("button", { name: "Yes", exact: true }).click();
await shot("11-birth-passed-yes-tapped", { full: false });

// Answered "Not yet" today.
const notYet = await female("Chiamaka", "60", [["SERVED", -117], ["PREGNANCY_CONFIRMED", -89]], [["HEAT_CHECK", -96, done_], ["PREGNANCY_CHECK", -89, done_], ["BIRTH_DUE", -10, { snoozedUntil: addDays(TODAY, 1) }]]);
await p.goto(`${BASE}/animals/${notYet}`);
await shot("12-birth-passed-not-yet");

// A male.
await p.goto(`${BASE}/animals/${boar}`);
await shot("13-male");

// The list: "Add the day you crossed her" for females not crossed.
await female("Uche", "70", [], []);
await p.goto(`${BASE}/animals`);
await shot("14-animals-list");

// Today with the same animals: a heat check due, getting ready (late), has she given birth, and Not yet.
await p.goto(`${BASE}/today`);
await shot("15-today");
const first = p.getByRole("region", { name: "Do this first" });
const lineCount = (loc) => loc.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
check((await lineCount(first.getByText("Do this first", { exact: true }))) === 1, "Today 360px: DO THIS FIRST on one line");
check((await lineCount(first.getByText(/days? late$/))) === 1, "Today 360px: 3 days late on one line");
const fits = await first.evaluate((card) => {
  const right = card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight);
  return [...card.querySelectorAll("p, span")].every((el) => el.getBoundingClientRect().right <= right + 0.5);
});
check(fits, "Today 360px: everything in the red card stays inside its padding");
check((await first.getByRole("button", { name: /^(Mark as done|Done)$/ }).count()) === 0, "Today: Has she given birth? has no Mark as done");
const notYetBtn = first.getByRole("button", { name: "Not yet", exact: true });
const navTop = await p.locator("nav").last().evaluate((n) => n.getBoundingClientRect().top);
const btnBottom = await notYetBtn.evaluate((b) => b.getBoundingClientRect().bottom);
check(btnBottom <= navTop && (await first.getByRole("button", { name: "Yes", exact: true }).isVisible()), "Today 360x640: Yes and Not yet show without scrolling", { btnBottom, navTop });
const amakaRow = p.getByRole("main").locator("li").filter({ hasText: /\bAmaka\b/ });
check((await amakaRow.count()) === 0, "Amaka is the top card, not also in the list");
const coming = p.getByRole("main").locator("section").filter({ has: p.getByRole("heading", { name: "Coming up" }) });
const comingName = coming.getByText("Big Mama Chioma", { exact: true });
check((await comingName.count()) === 1 && (await comingName.evaluate((el) => el.scrollWidth <= el.clientWidth)), "Coming up: the whole name, on 2 lines if needed");
check((await p.getByRole("button", { name: /^Show all/ }).count()) === 0, "no Show all (n)");

// A second birth asked in the list: Yes and Not yet right there too.
const second = await female("Nkechi", "61", [["SERVED", -116], ["PREGNANCY_CONFIRMED", -88]], [["HEAT_CHECK", -95, done_], ["PREGNANCY_CHECK", -88, done_], ["BIRTH_DUE", -9]]);
await p.goto(`${BASE}/today`);
await p.waitForLoadState("networkidle");
await p.getByRole("button", { name: /^Show \d+ more$/ }).click().catch(() => {});
const nkechiRow = p.getByRole("main").locator("li").filter({ hasText: "Nkechi" });
check((await nkechiRow.getByRole("group", { name: "Has she given birth?" }).getByRole("button", { name: "Not yet", exact: true }).count()) === 1 && (await nkechiRow.getByRole("button", { name: "Done", exact: true }).count()) === 0, "Also today: Has she given birth? with Yes and Not yet, no Done", await nkechiRow.innerText());
await shot("16-today-two-births");
void second;

void ada;
await db.query(`DELETE FROM "User" WHERE id=$1`, [userId]);
await b.close();
await db.end();
done();
