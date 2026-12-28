// Farmer pages when the network drops the app's database connections (cut, or frozen like a
// laptop or server changing network) and when the database cannot be reached at all: each page
// opens once, with no reload by itself and no error; with the database down, "This page did not
// load" with Try again, never a broken page. Fake farmer only.
import { chromium } from "playwright";
import { BASE, OUT, SMALL_PHONE, addAnimal, connectDb, dbNetwork, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const ctx = await newContext(b, SMALL_PHONE, { ip: "10.71.0.1" });
const p = await ctx.newPage();
await signUp(p, phone("741"), "1357");
const rosie = await addAnimal(p, db, { name: "Rosie", tag: "R9" });
const PAGES = [
  ["/today", /today|job/i],
  ["/animals", /animals/i],
  [`/animals/${rosie}`, /Rosie/],
];

const seen = { loads: 0, errors: [] };
p.on("load", () => seen.loads++);
p.on("pageerror", (e) => seen.errors.push(e.message.slice(0, 300)));
p.on("console", (m) => {
  if (m.type() === "error") seen.errors.push(m.text().slice(0, 300));
});

async function opensCleanly(path, heading, label) {
  seen.loads = 0;
  seen.errors.length = 0;
  const started = Date.now();
  const res = await p.goto(`${BASE}${path}`);
  await p.getByRole("heading", { level: 1 }).filter({ hasText: heading }).first().waitFor({ timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(3000); // long enough for a reload loop to show
  const broken = await p.getByText("This page did not load", { exact: true }).count();
  check(res?.status() === 200 && seen.loads === 1 && seen.errors.length === 0 && broken === 0, `${label}: ${path} opens once, no error`, { status: res?.status(), loads: seen.loads, errors: seen.errors, ms: Date.now() - started });
}

for (const [path, h] of PAGES) await opensCleanly(path, h, "normal");

check((await dbNetwork("cut")).ok, "relay: every open database connection dropped");
for (const [path, h] of PAGES) await opensCleanly(path, h, "after the connections dropped");

await p.waitForTimeout(2000); // idle longer than the check time the test server uses
const frozen = await dbNetwork("freeze");
check(frozen.ok && frozen.open > 0, "relay: open connections frozen (a network change)", frozen);
await p.waitForTimeout(2000);
for (const [path, h] of PAGES) await opensCleanly(path, h, "after the connections went silent");

// The database cannot be reached: a calm message, no reload, and Try again once it is back.
await dbNetwork("down");
seen.loads = 0;
await p.goto(`${BASE}/animals`);
const msg = p.getByText("This page did not load", { exact: true });
await msg.waitFor({ timeout: 20000 }).catch(() => {});
await p.waitForTimeout(4000);
check(await msg.isVisible(), "database down: This page did not load", await p.locator("body").innerText().then((t) => t.slice(0, 200)));
check(seen.loads === 1, "database down: the page does not reload by itself", seen.loads);
await p.screenshot({ path: `${OUT}/page-did-not-load.png` });
await dbNetwork("normal");
await p.getByRole("button", { name: "Try again" }).click();
const back = await p.getByRole("heading", { level: 1 }).filter({ hasText: /animals/i }).first().waitFor({ timeout: 20000 }).then(() => true, () => false);
check(back, "database back: Try again shows the page");

await dbNetwork("normal");
await b.close();
await db.end();
done();
