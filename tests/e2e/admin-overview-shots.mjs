// Screenshots of the admin Overview with fake farmers, on a laptop and a phone: first with only 5
// farmers (Bredda now), then with a busy month. Run by name on its own fresh database:
//   E2E_POSTGRES_PORT=5545 node tests/e2e/run.mjs admin-overview-shots
import { chromium } from "playwright";
import { copyFileSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { BASE, OUT, adminSignIn, connectDb, makeAnimal, makeJob, makePhone, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const SHOTS = new URL("../../photo-options/shots/", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const OWNER = { sub: "google-owner-1", email: "owner@bredda.test" };
const DAY = 86_400_000;
const lagosIso = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(d);
const today = lagosIso(new Date());
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const UTC = (n) => `($${n}::timestamptz AT TIME ZONE 'UTC')`;
const at = (daysAgo, hour = 9) => new Date(`${addDays(today, -daysAgo)}T${String(hour).padStart(2, "0")}:00:00+01:00`);
const rid = (p) => `e2e_${p}_${randomBytes(6).toString("hex")}`;
const NAMES = ["Ngozi Okafor", "Chidi Eze", "Halima Musa", "Kelechi Obi", "Amaka Nwosu", "Tunde Bello", "Aisha Sani", "Emeka Uche", "Funke Ade", "Bola Ige", "Yusuf Garba", "Chioma Ibe"];
const STATES = ["Oyo", "Ogun", "Kano", "Enugu", "Lagos", "Benue", "Kaduna", "Imo", "Ekiti", "Plateau"];
const TYPES = ["PIG", "GOAT", "PIG", "RABBIT", "SHEEP", "CATTLE", "PIG", "GOAT"];

let k = 0;
/** A fake farmer who joined `joinedDaysAgo` days ago and opened Bredda on the given days. */
async function farmer(joinedDaysAgo, visits = [], { phone = false } = {}) {
  k++;
  const userId = rid("user");
  await db.query(`INSERT INTO "User" (id, phone, "pinHash", name, state, "createdAt", "updatedAt") VALUES ($1, $2, 'x', $3, $4, ${UTC(5)}, now())`, [
    userId,
    `+234806${String(1000000 + k).slice(-7)}`,
    k % 4 === 0 ? null : NAMES[k % NAMES.length],
    k % 5 === 0 ? null : STATES[k % STATES.length],
    at(joinedDaysAgo, 8 + (k % 10)).toISOString(),
  ]);
  const sessionId = rid("session");
  await db.query(`INSERT INTO "Session" (id, "tokenHash", "userId", "expiresAt") VALUES ($1, $2, $3, now() + interval '300 days')`, [sessionId, rid("token"), userId]);
  for (const d of new Set([joinedDaysAgo, ...visits])) {
    if (d < 0) continue;
    await db.query(`INSERT INTO "FarmerDay" ("userId", date, "firstAt") VALUES ($1, $2, ${UTC(3)}) ON CONFLICT DO NOTHING`, [userId, addDays(today, -d), at(d, 10).toISOString()]);
  }
  if (phone) await makePhone(db, { userId, sessionId });
  return { userId, sessionId };
}
/** An animal saved `daysAgo`, crossed and maybe giving birth (records saved on those days). */
async function animal(f, daysAgo, { name, type = "PIG", crossedDaysAgo = null, birthDaysAgo = null } = {}) {
  const id = await makeAnimal(db, f.userId, { name, type });
  await db.query(`UPDATE "Animal" SET "createdAt"=${UTC(2)} WHERE id=$1`, [id, at(daysAgo, 11).toISOString()]);
  if (crossedDaysAgo !== null) {
    await db.query(`INSERT INTO "BreedingEvent" (id, "animalId", type, date, "createdAt") VALUES ($1, $2, 'SERVED', $3, ${UTC(4)})`, [rid("ev"), id, addDays(today, -crossedDaysAgo), at(crossedDaysAgo, 12).toISOString()]);
  }
  if (birthDaysAgo !== null) {
    await db.query(`INSERT INTO "BreedingEvent" (id, "animalId", type, date, "createdAt") VALUES ($1, $2, 'GAVE_BIRTH', $3, ${UTC(4)})`, [rid("ev"), id, addDays(today, -birthDaysAgo), at(birthDaysAgo, 13).toISOString()]);
  }
  return id;
}

async function shots(suffix) {
  for (const [device, opts] of [
    ["laptop", { viewport: { width: 1440, height: 900 } }],
    ["phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ]) {
    const ctx = await b.newContext(opts);
    const p = await ctx.newPage();
    await adminSignIn(p, OWNER);
    await p.goto(`${BASE}/admin?p=30`);
    await p.locator("[data-stat=farmers]").waitFor();
    await p.waitForLoadState("networkidle");
    await p.waitForTimeout(500);
    const name = `admin-overview${suffix}-${device}`;
    await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
    copyFileSync(`${OUT}/${name}.png`, `${SHOTS}/${name}.png`);
    const widths = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    check(widths[0] <= widths[1], `${name}: nothing sticks out`, widths);
    await ctx.close();
  }
}

// ---- Bredda now: 5 farmers ----
const a = await farmer(19, [18, 12, 6, 2, 0], { phone: true });
await animal(a, 19, { name: "Rosie", crossedDaysAgo: 18 });
await animal(a, 17, { name: "Big Mama" });
const b2 = await farmer(14, [13, 7, 1]);
await animal(b2, 14, { name: "Nanny", type: "GOAT", crossedDaysAgo: 9 });
const c = await farmer(9, [8, 3]);
await animal(c, 9, { name: "Snow", type: "RABBIT", crossedDaysAgo: 40, birthDaysAgo: 4 });
await farmer(5, [5]);
const e = await farmer(1, [0], { phone: true });
await animal(e, 1, { name: "Ada" });
check((await db.query(`SELECT count(*)::int n FROM "User"`)).rows[0].n === 5, "5 farmers");
await shots("-5-farmers");

// ---- A busy month: 140 more farmers ----
for (let i = 0; i < 140; i++) {
  const joined = Math.floor(Math.pow(Math.random(), 0.8) * 45);
  const visits = Array.from({ length: Math.floor(Math.random() * 10) }, () => Math.floor(Math.random() * Math.min(joined + 1, 30)));
  const f = await farmer(joined, visits, { phone: Math.random() < 0.6 });
  const animals = Math.floor(Math.random() * 3);
  for (let j = 0; j < animals; j++) {
    const saved = Math.max(0, joined - Math.floor(Math.random() * 3));
    const crossed = Math.random() < 0.6 ? Math.floor(Math.random() * Math.min(saved + 1, 30)) : null;
    const birth = Math.random() < 0.25 ? Math.floor(Math.random() * 30) : null;
    await animal(f, saved, { type: TYPES[(i + j) % TYPES.length], name: j ? null : NAMES[(i + 3) % NAMES.length].split(" ")[0], crossedDaysAgo: crossed, birthDaysAgo: birth });
  }
}
// Something to attend to: a birth 10 days late, and yesterday's 6pm job missing.
const late = await farmer(130, [2]);
const bisi = await animal(late, 130, { name: "Bisi", crossedDaysAgo: 125 });
await db.query(`UPDATE "BreedingEvent" SET date=$2 WHERE "animalId"=$1`, [bisi, addDays(today, -124)]);
await makeJob(db, bisi, "BIRTH_DUE", addDays(today, -17), { status: "DONE" });
for (const job of ["send-reminders", "push-morning", "birth-alarm"]) {
  await db.query(`INSERT INTO "CronRun" (id, job, date, "finishedAt") VALUES ($1, $2, $3, now())`, [rid("run"), job, addDays(today, -1)]);
}
await shots("");

await b.close();
await db.end();
done();
