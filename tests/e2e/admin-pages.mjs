// Every admin page opens once and stays put: no reload by itself, no error, no "Switched to client
// rendering". Then the same when the network drops the app's database connections (cut, or frozen
// like a laptop changing Wi-Fi), and a farmer page when the database cannot be reached at all:
// "This page did not load" with Try again, never a broken page. Fake data only.
import { chromium } from "playwright";
import { BASE, OUT, adminSignIn, dbNetwork, newContext, signUp, phone, suite } from "./lib.mjs";

const { check, done } = suite();
const b = await chromium.launch();
// The same Google account as the other admin suites: Bredda refuses a second Google ID for one staff email.
const OWNER = { sub: "google-owner-1", email: "owner@bredda.test" };
const PAGES = [
  ["/admin", "Overview"],
  ["/admin/farmers", "Farmers"],
  ["/admin/history", "History"],
];

/** Watches a page: how many times it loaded, and every error the browser saw. */
function watch(page) {
  const seen = { loads: 0, errors: [] };
  page.on("load", () => seen.loads++);
  page.on("pageerror", (e) => seen.errors.push(e.message.slice(0, 300)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource: the server responded with a status of 404/.test(m.text())) seen.errors.push(m.text().slice(0, 300));
  });
  return seen;
}

/** Opens a page, waits, and checks it loaded once, shows its heading and no error. */
async function opensCleanly(page, seen, path, heading, label) {
  seen.loads = 0;
  seen.errors.length = 0;
  const started = Date.now();
  const res = await page.goto(`${BASE}${path}`);
  await page.getByRole("heading", { level: 1, name: heading }).waitFor({ timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(4000); // long enough for a reload loop to show
  const h1 = await page.locator("main h1").first().innerText().catch(() => "-");
  check(
    res?.status() === 200 && seen.loads === 1 && h1 === heading && seen.errors.length === 0 && !(await page.getByText("did not load").count()),
    `${label}: ${path} opens once, shows ${heading}, no error`,
    { status: res?.status(), loads: seen.loads, h1, errors: seen.errors, ms: Date.now() - started },
  );
}

// ---- Signed in as owner: every page, as it is ----
const ctx = await newContext(b, { viewport: { width: 1366, height: 900 } });
const p = await ctx.newPage();
await adminSignIn(p, OWNER);
const seen = watch(p);
for (const [path, heading] of PAGES) await opensCleanly(p, seen, path, heading, "normal");

// Moving between pages with the menu: no reload either.
seen.loads = 0;
seen.errors.length = 0;
for (const [path, heading] of [...PAGES].reverse()) {
  await p.getByRole("navigation").getByRole("link", { name: heading, exact: true }).first().click();
  await p.waitForURL(`${BASE}${path}`);
  await p.getByRole("heading", { level: 1, name: heading }).waitFor();
}
await p.waitForTimeout(2000);
check(seen.loads === 0 && seen.errors.length === 0, "menu: Overview, Farmers, History without a reload or error", seen);

// ---- The network drops the open database connections ----
const cut = await dbNetwork("cut");
check(cut.ok, "relay: every open database connection dropped", cut);
for (const [path, heading] of PAGES) await opensCleanly(p, seen, path, heading, "after the connections dropped");

// ---- The connections go silent (a Wi-Fi change): the app finds out and opens new ones ----
await p.waitForTimeout(2000); // idle longer than the check time the test server uses
const frozen = await dbNetwork("freeze");
check(frozen.ok && frozen.open > 0, "relay: open connections frozen", frozen);
await p.waitForTimeout(2000);
for (const [path, heading] of PAGES) await opensCleanly(p, seen, path, heading, "after the connections went silent");

// ---- A farmer page when the database cannot be reached: a calm message, then Try again ----
{
  const fctx = await newContext(b, { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });
  const f = await fctx.newPage();
  await signUp(f, phone("731"), "1357");
  const fseen = watch(f);
  await dbNetwork("down");
  fseen.loads = 0;
  await f.goto(`${BASE}/animals`);
  const msg = f.getByText("This page did not load", { exact: true });
  await msg.waitFor({ timeout: 20000 }).catch(() => {});
  await f.waitForTimeout(4000);
  check(await msg.isVisible(), "database down: the farmer sees This page did not load", await f.locator("body").innerText().then((t) => t.slice(0, 200)));
  check(fseen.loads === 1, "database down: the page does not reload by itself", fseen.loads);
  await f.screenshot({ path: `${OUT}/page-did-not-load.png` });
  await dbNetwork("normal");
  await f.getByRole("button", { name: "Try again" }).click();
  const back = await f.getByRole("heading", { level: 1 }).filter({ hasText: /animals/i }).first().waitFor({ timeout: 20000 }).then(() => true, () => false);
  check(back, "database back: Try again shows the page", await f.locator("main").innerText().then((t) => t.slice(0, 120)));
  await fctx.close();
}

await dbNetwork("normal");
await b.close();
done();
