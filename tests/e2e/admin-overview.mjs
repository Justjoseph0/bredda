// The admin Overview (part 2): visits saved once a day per login, "Counting since" while the
// numbers are not whole, each number against the period before, real counts beside every
// percentage, and test accounts left out. Fake farmers only. Other suites share this database,
// so the numbers are read first and each check is about how much they change.
import { chromium } from "playwright";
import { copyFileSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { BASE, INVITE_CODE, OUT, adminSignIn, connectDb, makeAnimal, makeFarmer, makeJob, makePhone, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const SHOTS = new URL("../../photo-options/shots/", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const LAPTOP = { viewport: { width: 1366, height: 900 } };
const PHONE = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const OWNER = { sub: "google-owner-1", email: "owner@bredda.test" };
const TEST_PHONE = "+2348070000099"; // in ADMIN_TEST_ACCOUNTS (tests/e2e/run.mjs)

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  copyFileSync(`${OUT}/${name}.png`, `${SHOTS}/${name}.png`);
}

const DAY = 24 * 60 * 60 * 1000;
const lagosIso = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(d);
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const shortDay = (iso) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const ago = (days, minutes = 0) => new Date(Date.now() - days * DAY - minutes * 60_000);
const today = lagosIso(new Date());

// Times go in as UTC, the way the app saves them (this test runs on the computer's own time zone).
const UTC = (n) => `($${n}::timestamptz AT TIME ZONE 'UTC')`;
const newPhone = () => `+23481${String(randomBytes(4).readUInt32BE() % 1e8).padStart(8, "0")}`;
/** A fake farmer who joined at `joined`. */
async function farmer(joined, e164 = newPhone()) {
  const f = await makeFarmer(db, e164);
  await db.query(`UPDATE "User" SET "createdAt"=${UTC(2)} WHERE id=$1`, [f.userId, joined.toISOString()]);
  return f;
}
/** This farmer opened Bredda at this moment (its Lagos day). */
const visit = (userId, at) =>
  db.query(`INSERT INTO "FarmerDay" ("userId", date, "firstAt") VALUES ($1, $2, ${UTC(3)}) ON CONFLICT DO NOTHING`, [userId, lagosIso(at), at.toISOString()]);

/** Every number on the Overview, by card. */
async function stats(page, path = "/admin") {
  await page.goto(`${BASE}${path}`);
  await page.locator("[data-stat=farmers]").waitFor();
  return page.$$eval("[data-stat]", (els) => Object.fromEntries(els.map((e) => [e.dataset.stat, { ...e.dataset, text: e.innerText.replace(/\n+/g, " | ") }])));
}
const num = (s, key = "now") => Number(s[key]);

// ---- A farmer opening Bredda is saved once a day, per login ----
{
  const ctx = await newContext(b, PHONE);
  const p = await ctx.newPage();
  const one = phone("611");
  await signUp(p, one, "4321");
  const rows = async (n) =>
    (await db.query(`SELECT f.date::text d FROM "FarmerDay" f JOIN "User" u ON u.id=f."userId" WHERE u.phone=$1`, [n])).rows.map((r) => r.d);
  const e1 = `+234${one.replace(/\s/g, "").slice(1)}`;
  check(JSON.stringify(await rows(e1)) === JSON.stringify([today]), "a farmer who opens Bredda: today is saved", await rows(e1));
  await p.goto(`${BASE}/animals`);
  await p.waitForLoadState("networkidle");
  const cookie = (await ctx.cookies()).find((c) => c.name === "bredda_seen");
  check(!!cookie && cookie.httpOnly && cookie.value.startsWith(`${today}.`), "…and a cookie remembers the day and the login", cookie?.value);
  // With that cookie, more pages the same day do not write again (the row is gone and stays gone)…
  await db.query(`DELETE FROM "FarmerDay" WHERE "userId"=(SELECT id FROM "User" WHERE phone=$1)`, [e1]);
  await p.goto(`${BASE}/today`);
  await p.goto(`${BASE}/animals`);
  check((await rows(e1)).length === 0, "more pages the same day: the database is not written again");
  // …and without it (a new day, or another login) it is saved again.
  await ctx.clearCookies({ name: "bredda_seen" });
  await p.goto(`${BASE}/today`);
  check((await rows(e1)).length === 1, "without the cookie: saved again (once)");

  // Signing up counts as opening Bredda that day, even if no other page loads after it: every
  // page load after "Create account" is blocked, so only the sign-up itself can save it.
  {
    const c2 = await newContext(b, PHONE);
    const p2 = await c2.newPage();
    const three = phone("613");
    await p2.goto(`${BASE}/signup`);
    await p2.locator("#phone").waitFor();
    await p2.fill("#phone", three);
    await p2.fill("#pin", "4321");
    await p2.fill("#pinAgain", "4321");
    if (await p2.locator("#invite").count()) await p2.fill("#invite", INVITE_CODE);
    const loads = [];
    await p2.route("**/*", (route) => {
      if (route.request().method() === "POST") return route.continue();
      loads.push(new URL(route.request().url()).pathname);
      return route.abort();
    });
    await p2.getByRole("button", { name: "Create account" }).click();
    const e3 = `+234${three.replace(/\s/g, "").slice(1)}`;
    const made = async () => (await db.query(`SELECT 1 FROM "User" WHERE phone=$1`, [e3])).rowCount === 1;
    for (let i = 0; i < 50 && !(await made()); i++) await p2.waitForTimeout(100);
    await p2.waitForTimeout(500);
    check((await made()) && JSON.stringify(await rows(e3)) === JSON.stringify([today]), "signing up counts as opening Bredda that day (no other page loaded)", { saved: await rows(e3), blocked: loads.length });
    await c2.close();
  }

  // Another farmer logs in on the same phone the same day: a new login, so it is saved for them too.
  await ctx.clearCookies({ name: "bredda_session" });
  const two = phone("612");
  await signUp(p, two, "4321");
  const e2 = `+234${two.replace(/\s/g, "").slice(1)}`;
  check(JSON.stringify(await rows(e2)) === JSON.stringify([today]), "another farmer on the same phone the same day: saved for them too");
  await ctx.close();
}

// ---- Owner ----
const lap = await (await newContext(b, LAPTOP)).newPage();
lap.setDefaultTimeout(15000);
await adminSignIn(lap, OWNER);
const ph = await (await newContext(b, PHONE)).newPage();
ph.setDefaultTimeout(15000);
await adminSignIn(ph, OWNER);

// ---- Counting only started 3 days ago: no low numbers shown as if they were true ----
// Visits are put aside for this part and put back after it.
await db.query(`CREATE TABLE e2e_saved_days AS SELECT * FROM "FarmerDay"`);
await db.query(`DELETE FROM "FarmerDay"`);
const early = await farmer(ago(200));
await visit(early.userId, new Date(`${addDays(today, -3)}T10:00:00+01:00`));
{
  const s = await stats(lap);
  // 7 days looks back to 6 days ago; days are whole from 2 days ago, so in 4 days.
  check(
    s.active.ready === "no" && s.active.text.includes(`Counting since ${shortDay(addDays(today, -3))}`) && s.active.text.includes(`First full number on ${shortDay(addDays(today, 4))}`),
    "7 days, counting started 3 days ago: \"Counting since\" and when the first full number comes, not a number",
    s.active.text,
  );
  check(s["came-back"].ready === "no" && /Counting since/.test(s["came-back"].text), "came back after week 1: not counted yet either", s["came-back"].text);
  check(s.new.now !== undefined && /\d/.test(s.new.text), "new farmers are always known (Bredda always saved when farmers joined)", s.new.text);
  await ph.goto(`${BASE}/admin`);
  await ph.locator("[data-stat=active]").waitFor();
  await shot(ph, "admin-phone-overview-counting");

  const t = await stats(lap, "/admin?p=today");
  check(t.active.ready === undefined && t.active.before !== "" && /yesterday by this time/.test(t.active.text), "Today: whole already, compared with yesterday by this time", t.active.text);
}

await db.query(`INSERT INTO "FarmerDay" SELECT * FROM e2e_saved_days ON CONFLICT DO NOTHING`);
await db.query(`DROP TABLE e2e_saved_days`);

// ---- Counting for a long time: every number, against the period before ----
await visit(early.userId, ago(80));
const base7 = await stats(lap);
const baseToday = await stats(lap, "/admin?p=today");

const old = ago(100);
// Active now: 3 today, 1 three days ago. Active before: 2 ten days ago, and the cohort below.
for (let i = 0; i < 3; i++) await visit((await farmer(old)).userId, ago(0, 1));
await visit((await farmer(old)).userId, ago(3));
for (let i = 0; i < 2; i++) await visit((await farmer(old)).userId, ago(10));
// Seven days ago, but later in the day than now: not "before by this time".
const lateSameDay = new Date(Date.now() - 7 * DAY + 30_000);
if (lagosIso(lateSameDay) === addDays(today, -7)) await visit((await farmer(old)).userId, lateSameDay);

// New farmers: 2 now, 1 in the 7 days before.
// Added an animal: 1 of the 2 new now; the one before saved one half a day after joining, so by
// the same point (7 days ago) it counts.
const newNow = await farmer(ago(0, 1));
await farmer(ago(0, 2));
await makeAnimal(db, newNow.userId, { name: "First" });
const newBefore = await farmer(ago(8));
const firstOld = await makeAnimal(db, newBefore.userId, { name: "Early" });
await db.query(`UPDATE "Animal" SET "createdAt"=${UTC(2)} WHERE id=$1`, [firstOld, ago(7, 600).toISOString()]);

// Came back after week 1, now: joined 17 days ago; 3 opened Bredda in their second week (day 8,
// 9 days ago), 1 only in their first week, 1 never.
for (let i = 0; i < 3; i++) {
  const f = await farmer(ago(17));
  await visit(f.userId, new Date(`${addDays(lagosIso(ago(17)), 8)}T12:00:00+01:00`));
}
{
  const f = await farmer(ago(17));
  await visit(f.userId, new Date(`${addDays(lagosIso(ago(17)), 3)}T12:00:00+01:00`));
  await farmer(ago(17));
}
// …and before: joined 24 days ago; 1 of 2 came back.
{
  const f = await farmer(ago(24));
  await visit(f.userId, new Date(`${addDays(lagosIso(ago(24)), 8)}T12:00:00+01:00`));
  await farmer(ago(24));
}

// Records: an animal now and one 9 days ago, a crossing, a birth and a job done now, a late job.
const keeper = await farmer(old);
await makeAnimal(db, keeper.userId, { name: "Ada" });
const oldAnimal = await makeAnimal(db, keeper.userId, { name: "Bisi" });
await db.query(`UPDATE "Animal" SET "createdAt"=${UTC(2)} WHERE id=$1`, [oldAnimal, ago(9).toISOString()]);
const mum = await makeAnimal(db, keeper.userId, { name: "Chioma" });
await db.query(`INSERT INTO "BreedingEvent" (id, "animalId", type, date) VALUES ($1, $2, 'SERVED', $3), ($4, $2, 'GAVE_BIRTH', $5)`, [
  `e2e_ev_${randomBytes(4).toString("hex")}`, mum, addDays(today, -120), `e2e_ev_${randomBytes(4).toString("hex")}`, today,
]);
const doneJob = await makeJob(db, await makeAnimal(db, keeper.userId, { tag: "D1" }), "HEAT_CHECK", addDays(today, -2), { status: "DONE" });
await db.query(`UPDATE "Reminder" SET "completedAt"=(now() AT TIME ZONE 'UTC') - interval '1 minute' WHERE id=$1`, [doneJob]);
const lateOwner = await farmer(old);
await makeJob(db, await makeAnimal(db, lateOwner.userId, { tag: "L1" }), "HEAT_CHECK", addDays(today, -4));
// Put off with "Not sure" until tomorrow: not late.
await makeJob(db, await makeAnimal(db, lateOwner.userId, { tag: "L2" }), "PREGNANCY_CHECK", addDays(today, -4), { snoozedUntil: addDays(today, 1) });
await makePhone(db, keeper);

// A test account (ADMIN_TEST_ACCOUNTS) does all of it too, and is never counted.
const tester = await farmer(ago(0, 3), TEST_PHONE);
await visit(tester.userId, ago(0, 3));
await makeAnimal(db, tester.userId, { name: "Test" });
await makeJob(db, await makeAnimal(db, tester.userId, { tag: "T1" }), "HEAT_CHECK", addDays(today, -4));
await makePhone(db, tester);

const s = await stats(lap);
const d = (k, key = "now") => num(s[k], key) - num(base7[k], key);
check(d("active") === 4 && d("active", "before") === 5, "active farmers: +4 now, +5 the 7 days before (not someone later in the day 7 days ago)", [d("active"), d("active", "before")]);
check(d("new") === 2 && d("new", "before") === 1, "new farmers: +2 now, +1 before (and not the test account)", [d("new"), d("new", "before")]);
check(
  d("came-back", "back") === 3 && d("came-back", "of") === 5 && d("came-back", "beforeBack") === 1 && d("came-back", "beforeOf") === 2,
  "came back after week 1: 3 of 5 now, 1 of 2 before",
  s["came-back"].text,
);
check(/\d+% \(\d+ of \d+\)/.test(s["came-back"].text), "a percentage always has the real count beside it: \"60% (3 of 5)\"", s["came-back"].text);
check(/\d+% of all farmers \(\d+ of \d+\)/.test(s.active.text), "active: \"…% of all farmers (n of m)\"", s.active.text);
check(/(up from|down from|the same as)[^|]*the 7 days before/.test(s.new.text), "each number says how it compares: \"up from 8 the 7 days before\"", s.new.text);
check(
  d("added-animal", "yes") === 1 && d("added-animal", "of") === 2 && d("added-animal", "beforeYes") === 1 && d("added-animal", "beforeOf") === 1,
  "added an animal: 1 of 2 new farmers now, 1 of 1 before",
  s["added-animal"].text,
);
check(/\d+% \(\d+ of \d+\)/.test(s["added-animal"].text), "…with the real count: \"50% (1 of 2)\"", s["added-animal"].text);
// Animals now: First, Ada, Chioma, D1, L1 and L2 (the test account's are not counted);
// before: Bisi and Early.
check(d("animals") === 6 && d("animals", "before") === 2 && d("crossings") === 1 && d("births") === 1 && d("jobs-done") === 1, "animals, crossings, births and jobs done", [d("animals"), d("animals", "before"), d("crossings"), d("births"), d("jobs-done")]);
const late = (x) => Number(x.late.text.match(/Jobs late \| (\d+)/)?.[1]);
check(late(s) - late(base7) === 1, "jobs late: the late one, not the one put off until tomorrow, not the test account's", s.late.text);
const phones = (x) => Number(x.phones.text.match(/reminders on \| (\d+)/)?.[1]);
check(phones(s) - phones(base7) === 1, "phones with reminders on: +1, not the test account's", s.phones.text);
const total = (x) => Number(x.farmers.text.match(/total \| ([\d,]+)/)?.[1].replace(/,/g, ""));
check(total(s) > 0 && (await lap.getByText("1 test account left out").count()) === 1, "1 test account left out, and it says so");

const t = await stats(lap, "/admin?p=today");
check(num(t.active) - num(baseToday.active) === 3 && num(t.new) - num(baseToday.new) >= 0, "Today: the 3 who opened Bredda today", t.active.text);

// Phones and laptops: nothing sticks out at 360px.
await ph.goto(`${BASE}/admin`);
await ph.locator("[data-stat=farmers]").waitFor();
const widths = await ph.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
check(widths[0] <= widths[1], "phone at 360px: nothing sticks out", widths);
const tabs = await ph.getByRole("navigation", { name: "Period" }).getByRole("link").evaluateAll((ls) =>
  ls.map((l) => {
    const r = document.createRange();
    r.selectNodeContents(l);
    return [l.innerText, new Set([...r.getClientRects()].map((c) => Math.round(c.top))).size];
  }),
);
check(tabs.map((t) => t[0]).join(",") === "Today,7 days,30 days" && tabs.every((t) => t[1] === 1), "periods in order, each on one line", tabs);
await ph.mouse.wheel(0, 1500);
await ph.waitForTimeout(300);
const barTop = await ph.getByRole("button", { name: "Menu" }).evaluate((el) => el.getBoundingClientRect().top);
check(barTop >= 0 && barTop < 40, "phone: the top bar stays on screen when scrolling", barTop);
await ph.mouse.wheel(0, -3000);
// ---- What just happened: the same thing back to back is one line ----
{
  const three = [await farmer(ago(300)), await farmer(ago(300)), await farmer(ago(300))];
  for (const f of three) await makePhone(db, f);
  await lap.goto(`${BASE}/admin`);
  const feed = lap.locator("section", { has: lap.getByRole("heading", { name: "What just happened" }) });
  await feed.waitFor();
  const text = await feed.innerText();
  // At least these 3 (another farmer's phone may have joined them just before), always one line.
  const n = Number(text.match(/(\d+) farmers turned on phone reminders/)?.[1] ?? 0);
  check(n >= 3 && (text.match(/turned on phone reminders/g) ?? []).length === 1, "What just happened: the farmers who turned on phone reminders, as one line", text.replace(/\n+/g, " | "));
}

// ---- Needs attention: a daily job that did not run, a birth very late ----
{
  // Runs are noted from yesterday: three of yesterday's jobs ran, the 6pm one did not.
  for (const job of ["send-reminders", "push-morning", "birth-alarm"]) {
    await db.query(`INSERT INTO "CronRun" (id, job, date, "finishedAt") VALUES ($1, $2, $3, now()) ON CONFLICT (job, date) DO NOTHING`, [`e2e_run_${job}`, job, addDays(today, -1)]);
  }
  const sow = await farmer(ago(200));
  const bisi = await makeAnimal(db, sow.userId, { name: "Late Bisi" });
  await db.query(`INSERT INTO "BreedingEvent" (id, "animalId", type, date) VALUES ('e2e_event_latebisi', $1, 'SERVED', $2)`, [bisi, addDays(today, -125)]);
  await makeJob(db, bisi, "BIRTH_DUE", addDays(today, -18), { status: "DONE" });
  await lap.goto(`${BASE}/admin`);
  const att = lap.getByRole("region", { name: "Needs attention" }).last();
  await att.waitFor();
  const text = await att.innerText();
  check(text.includes("The 6pm phone reminders did not run yesterday"), "Needs attention: yesterday's 6pm job did not run", text.replace(/\n+/g, " | "));
  check(!text.includes("7am phone reminders did not run yesterday") && !text.includes("1pm birth alarm did not run yesterday"), "…the jobs that ran are not listed", text.replace(/\n+/g, " | "));
  check(/births? more than 7 days late/.test(text) && text.includes("Late Bisi"), "Needs attention: a birth more than 7 days late, by name", text.replace(/\n+/g, " | "));

  // Charts: counts are whole numbers on every axis.
  const ticks = await lap.locator("svg text").allInnerTexts();
  check(ticks.filter((t) => /^[\d.,]+$/.test(t)).every((t) => !t.includes(".")), "charts: whole numbers only, never 2.5 farmers", ticks.filter((t) => /^[\d.,]+$/.test(t)));
  // "Added an animal": says what it went down (or up) from.
  const added = await lap.locator("[data-stat=added-animal]").innerText();
  check(!/[▲▼]/.test(added) || /(up|down) from \d+% \(\d+ of \d+\)/.test(added) || /the same as/.test(added), "Added an animal: the arrow says from what", added.replace(/\n+/g, " | "));

  // Phone: Needs attention above the numbers.
  await ph.goto(`${BASE}/admin`);
  await ph.locator("[data-stat=active]").waitFor();
  const order = await ph.evaluate(() => {
    const att = [...document.querySelectorAll('section[aria-label="Needs attention"]')].find((e) => e.getClientRects().length);
    const tiles = document.querySelector('section[aria-label="Farmers"]');
    return att && tiles ? att.getBoundingClientRect().top < tiles.getBoundingClientRect().top : null;
  });
  check(order === true, "phone: Needs attention comes before the number cards", order);
}

await lap.goto(`${BASE}/admin`);
await lap.locator("[data-stat=farmers]").waitFor();
await shot(lap, "admin-laptop-overview");
await shot(ph, "admin-phone-overview");

await b.close();
await db.end();
done();
