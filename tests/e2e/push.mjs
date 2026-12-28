// Phone reminders (web push).
//   1. The daily messages, on a server whose clock is on the next Monday: the words, the link,
//      7am and 6pm rules, jobs more than 7 days late left out, never the same one twice.
//   2. The Sunday summary, on a server whose clock is on the next Sunday.
//   3. Phones: gone and failing phones removed, expired logins skipped.
//   4. In the browser: the "Bredda will remind you" screen (after a crossing, once on Today, the
//      permission box only after Yes, Later at most 3 times), Settings (switch, test, blocked),
//      logging out and in again (one tap), another farmer on the same phone, the install guide
//      first and never at the same time, iPhone in Safari.
// Messages go to a fake push service; this suite decrypts them as a phone would.
import { chromium, devices } from "playwright";
import { copyFileSync, mkdirSync } from "node:fs";
import {
  BASE,
  MONDAY,
  MONDAY_DAYS,
  OUT,
  PIXEL_7,
  PUSH,
  SMALL_PHONE,
  SUNDAY,
  SUNDAY_DAYS,
  addAnimal,
  addDays,
  connectDb,
  e164,
  lagosToday,
  logEvent,
  logIn,
  makeAnimal,
  makeEvent,
  makeFarmer,
  makeJob,
  makePhone,
  newContext,
  openPush,
  phone,
  phoneKeys,
  pushMessages,
  runCron,
  signUp,
  suite,
} from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const SHOTS = new URL("../../photo-options/shots/", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  copyFileSync(`${OUT}/${name}.png`, `${SHOTS}/${name}.png`);
};

const clearPush = () => fetch(`${PUSH}/messages`, { method: "DELETE" });
/**
 * The 7am message for one job on today's real date (sections 6 and 9): on a Sunday it is the
 * week's summary instead, by design (push-messages.ts), so a run on a Sunday expects that.
 */
const IS_SUNDAY = new Date(`${lagosToday()}T12:00:00Z`).getUTCDay() === 0;
const dailyMessage = (weekday, sunday) => (IS_SUNDAY ? `This week: 1 job. Today: ${sunday}.` : weekday);
/** Messages the fake push service got for one phone, opened. */
async function inbox(phoneRec) {
  const all = await pushMessages();
  return all.filter((m) => m.path === phoneRec.path).map((m) => ({ ...m, data: openPush(phoneRec.keys, m.body) }));
}
/** What the push service should be told to keep a message for: until midnight in Lagos. */
function secondsLeftToday() {
  const now = Date.now();
  const lagos = new Date(now + 3600_000);
  return Math.floor((Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate() + 1) - 3600_000 - now) / 1000);
}
/** Kept until the end of the day in Lagos, high urgency: the settings of every Bredda message. */
const likeEveryMessage = (m) => Math.abs(Number(m?.ttl) - secondsLeftToday()) <= 120 && m?.urgency === "high";
const deliveriesFor = async (userId) =>
  (await db.query(`SELECT d.kind, d.result, d."phoneId", d."shownAt", d."tokenHash" FROM "PushDelivery" d WHERE d."userId"=$1 ORDER BY d."sentAt"`, [userId])).rows;
const sendsFor = async (userId) =>
  (await db.query(`SELECT to_char(date,'YYYY-MM-DD') d, slot, body FROM "PushSend" WHERE "userId"=$1 ORDER BY "createdAt"`, [userId])).rows;

// A farmer with one phone and one or more animals with jobs. Names are the farmer's own.
let n = 100;
async function farmer() {
  n++;
  const f = await makeFarmer(db, e164(String(n)));
  return { ...f, phone: await makePhone(db, f) };
}

// The same, with a number of its own (outside the counter, so later farmers keep theirs).
async function farmerAt(number) {
  const f = await makeFarmer(db, e164(number));
  return { ...f, phone: await makePhone(db, f) };
}

// =============================================================================================
// 1. Monday: 7am and 6pm
// =============================================================================================
{
  const M = lagosToday(MONDAY_DAYS);
  check(new Date(`${M}T12:00:00Z`).getUTCDay() === 1, "test setup: the Monday server's day is a Monday", M);

  const f1 = await farmer();
  const rosie = await makeAnimal(db, f1.userId, { name: "Rosie", tag: "R-1" });
  await makeJob(db, rosie, "HEAT_CHECK", M);

  const f2 = await farmer();
  const pig014 = await makeAnimal(db, f2.userId, { tag: "014" });
  const f2job = await makeJob(db, pig014, "PREGNANCY_CHECK", M);

  const f3 = await farmer();
  const ada = await makeAnimal(db, f3.userId, { name: "Ada" });
  await makeJob(db, ada, "BIRTH_DUE", M); // pigs: birth 7 days after "get ready"

  const f4 = await farmer();
  const bisi = await makeAnimal(db, f4.userId, { name: "Bisi" });
  await makeEvent(db, bisi, "SERVED", addDays(M, -116)); // birth was due 2 days ago
  await makeJob(db, bisi, "BIRTH_DUE", addDays(M, -9));

  const f5 = await farmer();
  await makeJob(db, await makeAnimal(db, f5.userId, { name: "Kemi" }), "HEAT_CHECK", M);
  await makeJob(db, await makeAnimal(db, f5.userId, { name: "Lola" }), "PREGNANCY_CHECK", M);

  const f6 = await farmer();
  const nneka = await makeAnimal(db, f6.userId, { name: "Nneka" });
  await makeJob(db, nneka, "HEAT_CHECK", addDays(M, -1));
  await makeJob(db, nneka, "PREGNANCY_CHECK", M);

  const f7 = await farmer();
  const ozioma = await makeAnimal(db, f7.userId, { name: "Ozioma" });
  await makeJob(db, ozioma, "HEAT_CHECK", addDays(M, -7));

  const fLate = await farmerAt("186");
  await makeJob(db, await makeAnimal(db, fLate.userId, { name: "Pela" }), "PREGNANCY_CHECK", addDays(M, -1));

  const f8 = await farmer();
  await makeJob(db, await makeAnimal(db, f8.userId, { name: "Patience" }), "HEAT_CHECK", addDays(M, -8));

  const f9 = await farmer();
  await makeJob(db, await makeAnimal(db, f9.userId, { name: "Queen" }), "HEAT_CHECK", M, { snoozedUntil: addDays(M, 1) });

  const f10 = await farmer();
  await makeJob(db, await makeAnimal(db, f10.userId, { name: "Ruth" }), "HEAT_CHECK", M, { status: "DONE" });

  const f11 = await makeFarmer(db, e164("121")); // no phone
  await makeJob(db, await makeAnimal(db, f11.userId, { name: "Sade" }), "HEAT_CHECK", M);

  // For the 6pm wording: her birth date was yesterday; "Not yet" yesterday on a birth 10 days late; three jobs today.
  const f13 = await farmerAt("181");
  const funmi = await makeAnimal(db, f13.userId, { name: "Funmi" });
  await makeEvent(db, funmi, "SERVED", addDays(M, -115));
  await makeJob(db, funmi, "BIRTH_DUE", addDays(M, -8));
  const f14 = await farmerAt("182");
  const hope = await makeAnimal(db, f14.userId, { name: "Hope" });
  await makeEvent(db, hope, "SERVED", addDays(M, -124));
  await makeJob(db, hope, "BIRTH_DUE", addDays(M, -17), { status: "DONE", snoozedUntil: M });
  const f15 = await farmerAt("183");
  await makeJob(db, await makeAnimal(db, f15.userId, { name: "Test pig" }), "HEAT_CHECK", M);
  await makeJob(db, await makeAnimal(db, f15.userId, { name: "Ify" }), "PREGNANCY_CHECK", M);
  await makeJob(db, await makeAnimal(db, f15.userId, { name: "Joy" }), "BIRTH_DUE", M);

  // These test the ordinary 7am and 6pm messages about births, so their birth alarm is off
  // (section 9 tests the alarm).
  await db.query(`UPDATE "User" SET "birthAlarm"=false WHERE id = ANY($1)`, [[f3, f4, f13, f14, f15].map((f) => f.userId)]);

  const f12 = await makeFarmer(db, e164("122"), { expired: true });
  const f12phone = await makePhone(db, f12);
  await makeJob(db, await makeAnimal(db, f12.userId, { name: "Tola" }), "HEAT_CHECK", M);

  await clearPush();
  const unauth = await runCron(MONDAY, "push-morning", "wrong");
  check(unauth.status === 401, "morning job: refused without Vercel Cron's secret", unauth.status);

  const run1 = await runCron(MONDAY, "push-morning");
  check(run1.status === 200 && run1.body.date === M, "morning job ran for Monday", run1.body);

  const one = async (f) => (await inbox(f.phone))[0];
  const m1 = await one(f1);
  check(m1?.data.body === "Check Rosie for heat today", "7am, one heat check: the name she was saved with", m1?.data);
  check(m1?.data.title === "Bredda" && m1?.data.url === `/animals/${rosie}`, "one animal: tapping opens her page", m1?.data);
  check(likeEveryMessage(m1) && m1?.encoding === "aes128gcm" && m1?.vapid, "morning: kept until midnight in Lagos, high urgency, encrypted, signed", { ttl: m1?.ttl, expected: secondsLeftToday(), urgency: m1?.urgency, encoding: m1?.encoding, vapid: m1?.vapid });
  check(/^[a-f0-9]{32}$/.test(m1?.data.shown ?? ""), "the message carries its own token for \"shown\"", m1?.data);
  const d1 = await deliveriesFor(f1.userId);
  check(d1.length === 1 && d1[0].kind === "MORNING" && d1[0].result === "SENT" && d1[0].phoneId === f1.phone.phoneId && d1[0].shownAt === null && d1[0].tokenHash !== m1?.data.shown, "recorded: morning, sent to her phone, not shown yet (only the token's hash kept)", d1);
  check((await one(f2))?.data.body === "Check if Pig 014 is pregnant today", "no name: the kind and tag", (await one(f2))?.data.body);
  check((await one(f3))?.data.body === "Get ready, Ada is due in 7 days", "birth coming: the real number of days", (await one(f3))?.data.body);
  check((await one(f4))?.data.body === "Has Bisi given birth?", "birth overdue: has she given birth", (await one(f4))?.data.body);
  const m5 = await one(f5);
  check(m5?.data.body === "You have 2 jobs today" && m5?.data.url === "/today", "two animals: \"You have 2 jobs today\", opens Today", m5?.data);
  const m6 = await one(f6);
  check(m6?.data.body === "You have 2 jobs today" && m6?.data.url === `/animals/${nneka}`, "two jobs, one animal: opens her page", m6?.data);
  check((await one(f7))?.data.body === "Ozioma's heat check is 7 days late", "7 days late: still in the daily message, and says it is late", (await one(f7))?.data.body);
  check((await one(fLate))?.data.body === "Pela's pregnancy check is 1 day late", "1 day late: the pregnancy check says so", (await one(fLate))?.data.body);
  check((await inbox(f8.phone)).length === 0, "more than 7 days late: left out of the daily message");
  check((await inbox(f9.phone)).length === 0, "put off with \"Not yet\": nothing");
  check((await inbox(f10.phone)).length === 0, "already done: nothing");
  check((await sendsFor(f11.userId)).length === 0, "no phone: nothing recorded or sent");
  check((await inbox(f12phone)).length === 0, "login expired: that phone gets nothing");

  // Run twice: never the same one twice.
  const countBefore = (await pushMessages()).length;
  const run2 = await runCron(MONDAY, "push-morning");
  check(run2.body.sent === 0 && run2.body.alreadySent >= 7, "morning job run again: claims nothing new", run2.body);
  check((await pushMessages()).length === countBefore, "morning job run again: no message sent twice", { before: countBefore, after: (await pushMessages()).length });

  // 6pm: only jobs due today that are still not answered.
  await db.query(`UPDATE "Reminder" SET status='DONE', "completedAt"=now() WHERE id=$1`, [f2job]);
  await clearPush();
  const eve = await runCron(MONDAY, "push-evening");
  check(eve.status === 200, "evening job ran", eve.body);
  const e1 = await one(f1);
  check(e1?.data.body === "Did you check Rosie for heat today?" && e1?.data.url === `/animals/${rosie}`, "6pm, a heat check: \"Did you check Rosie for heat today?\"", e1?.data);
  check(likeEveryMessage(e1), "evening: kept until midnight in Lagos, high urgency", { ttl: e1?.ttl, expected: secondsLeftToday(), urgency: e1?.urgency });
  check((await one(f5))?.data.body === "Did you check if Lola is pregnant? 1 more job waiting.", "6pm, two jobs: the more important one named, and how many more", (await one(f5))?.data.body);
  check((await one(f6))?.data.body === "Did you check if Nneka is pregnant?", "6pm counts only jobs due today (not yesterday's)", (await one(f6))?.data.body);
  check((await one(f3))?.data.body === "Is everything ready for Ada to give birth?", "6pm, getting ready for a birth", (await one(f3))?.data.body);
  check((await one(f13))?.data.body === "Has Funmi given birth?", "6pm, the day after her birth date: \"Has Funmi given birth?\"", (await one(f13))?.data.body);
  check((await one(f14))?.data.body === "Has Hope given birth?" && (await one(f14))?.data.url === `/animals/${hope}`, "6pm after \"Not yet\": asked again, however late the birth", (await one(f14))?.data);
  check((await one(f15))?.data.body === "Is everything ready for Joy to give birth? 2 more jobs waiting." && (await one(f15))?.data.url === "/today", "6pm, three jobs: the birth first, \"2 more jobs waiting\", opens Today", (await one(f15))?.data);
  check((await inbox(f2.phone)).length === 0, "6pm: the job was answered, so nothing");
  check((await inbox(f7.phone)).length === 0 && (await inbox(f4.phone)).length === 0, "6pm: late jobs (not due today, birth 2 days late and not put off) send nothing");
  const before6 = (await pushMessages()).length;
  await runCron(MONDAY, "push-evening");
  check((await pushMessages()).length === before6, "evening job run again: nothing sent twice");

  let most = 0;
  for (const f of [f1, f2, f3, f4, f5, f6, f7, f8, f9, f10]) {
    const perDay = {};
    for (const s of await sendsFor(f.userId)) perDay[s.d] = (perDay[s.d] ?? 0) + 1;
    most = Math.max(most, ...Object.values(perDay), 0);
  }
  check(most <= 2, "never more than 2 a day for any farmer", most);
}

// =============================================================================================
// 2. Sunday: the week ahead, joined with that day's jobs
// =============================================================================================
{
  const S = lagosToday(SUNDAY_DAYS);
  check(new Date(`${S}T12:00:00Z`).getUTCDay() === 0, "test setup: the Sunday server's day is a Sunday", S);

  const s1 = await farmer();
  const amaka = await makeAnimal(db, s1.userId, { name: "Amaka" });
  await makeJob(db, amaka, "HEAT_CHECK", S);
  await makeJob(db, await makeAnimal(db, s1.userId, { name: "Chi" }), "PREGNANCY_CHECK", addDays(S, 3));
  await makeJob(db, await makeAnimal(db, s1.userId, { name: "Dupe" }), "BIRTH_DUE", addDays(S, 6));
  await makeJob(db, await makeAnimal(db, s1.userId, { name: "Ebere" }), "HEAT_CHECK", addDays(S, -10));

  const s2 = await farmer(); // animals, but no jobs this week
  await makeJob(db, await makeAnimal(db, s2.userId, { name: "Funke" }), "HEAT_CHECK", addDays(S, 9));

  const s3 = await farmer(); // only a job more than 7 days late
  const gift = await makeAnimal(db, s3.userId, { name: "Gift" });
  await makeJob(db, gift, "PREGNANCY_CHECK", addDays(S, -12));

  const s4 = await farmer(); // two jobs today, nothing else
  await makeJob(db, await makeAnimal(db, s4.userId, { name: "Hauwa" }), "HEAT_CHECK", S);
  await makeJob(db, await makeAnimal(db, s4.userId, { name: "Ife" }), "HEAT_CHECK", S);

  const s5 = await farmer(); // one job later this week; one a day too far
  const jumoke = await makeAnimal(db, s5.userId, { name: "Jumoke" });
  await makeJob(db, jumoke, "HEAT_CHECK", addDays(S, 2));
  await makeJob(db, jumoke, "PREGNANCY_CHECK", addDays(S, 7));

  await clearPush();
  const run = await runCron(SUNDAY, "push-morning");
  check(run.status === 200 && run.body.date === S, "Sunday morning job ran", run.body);
  const one = async (f) => (await inbox(f.phone))[0]?.data;
  const a = await one(s1);
  check(a?.body === "This week: 3 jobs. Today: check Amaka for heat. 1 late job is still waiting." && a?.url === "/today", "Sunday: the week, today's job, and the job more than 7 days late", a);
  check((await inbox(s2.phone)).length === 0 && (await sendsFor(s2.userId)).length === 0, "Sunday, no jobs this week: nothing");
  const g = await one(s3);
  check(g?.body === "1 late job is still waiting." && g?.url === `/animals/${gift}`, "Sunday: a job more than 7 days late is mentioned", g);
  check((await one(s4))?.body === "This week: 2 jobs. Today: 2 jobs.", "Sunday: two jobs today", await one(s4));
  check((await one(s5))?.body === "This week: 1 job.", "Sunday: only the next 7 days count", await one(s5));

  await clearPush();
  await runCron(SUNDAY, "push-evening");
  check((await one(s1))?.body === "Did you check Amaka for heat today?", "Sunday evening: the usual 6pm message", await one(s1));
  check((await inbox(s3.phone)).length === 0, "Sunday evening: no late jobs");
}

// =============================================================================================
// 3. Phones that stop working
// =============================================================================================
{
  const M = lagosToday(MONDAY_DAYS);
  const f = await makeFarmer(db, e164("131"));
  const ok = await makePhone(db, f, "push");
  const gone = await makePhone(db, f, "gone");
  const failing = await makePhone(db, f, "fail");
  const nearlyDead = await makePhone(db, f, "fail");
  await db.query(`UPDATE "PushSubscription" SET failures=4 WHERE id=$1`, [nearlyDead.phoneId]);
  await makeJob(db, await makeAnimal(db, f.userId, { name: "Uche" }), "HEAT_CHECK", M);
  // Only this farmer has a job on this day that is still unsent: the Monday morning slot is
  // already taken for the others, and this farmer's is not.
  await clearPush();
  await runCron(MONDAY, "push-morning");
  const left = (await db.query(`SELECT id, failures FROM "PushSubscription" WHERE "userId"=$1`, [f.userId])).rows;
  const has = (p) => left.some((r) => r.id === p.phoneId);
  check((await inbox(ok)).length === 1, "a farmer with several phones: each working phone gets it");
  check(!has(gone), "a phone the push service says is gone: removed at once");
  check(has(failing) && left.find((r) => r.id === failing.phoneId).failures === 1, "a phone that failed once: kept, failure counted");
  check(!has(nearlyDead), "a phone that failed 5 times in a row: removed");
  const sent = (await db.query(`SELECT "phonesSent", "phonesFailed" FROM "PushSend" WHERE "userId"=$1`, [f.userId])).rows[0];
  check(sent?.phonesSent === 1 && sent?.phonesFailed === 3, "the record says 1 phone got it, 3 did not", sent);
  const results = (await deliveriesFor(f.userId)).map((d) => `${d.result}${d.phoneId ? "" : " (phone removed)"}`).sort().join(", ");
  check(results === "FAILED, FAILED (phone removed), GONE (phone removed), SENT", "each phone's answer recorded; removed phones keep their record", results);
}

// =============================================================================================
// 4. In the browser
// =============================================================================================
// Full headless Chrome: the lighter headless shell cannot show notifications at all.
const b = await chromium.launch({ channel: "chromium" });
const DIALOG = "Bredda will remind you";
const GUIDE = "Put Bredda on your phone";

/**
 * A phone whose push sign-up goes to the fake push service. The phone's permission starts as
 * "not asked" (or "blocked"); the permission box counts how often it was opened.
 */
async function pushPhone(opts = {}, { permission = "default", installGuide = false, pushPrompt = true, ip, local } = {}) {
  const ctx = await newContext(b, { ...PIXEL_7, ...opts }, { installGuide, pushPrompt, ip });
  const keys = phoneKeys();
  const endpoint = `${PUSH}/push/${Math.random().toString(36).slice(2)}`;
  await ctx.grantPermissions(["notifications"], { origin: BASE });
  await ctx.addInitScript(
    ({ endpoint, p256dh, auth, permission, local }) => {
      for (const [k, v] of Object.entries(local ?? {})) if (!sessionStorage.getItem(`set-${k}`)) {
        localStorage.setItem(k, JSON.stringify(v));
        sessionStorage.setItem(`set-${k}`, "1");
      }
      const state = () => localStorage.getItem("e2e-permission") ?? permission;
      Object.defineProperty(Notification, "permission", { get: state, configurable: true });
      Notification.requestPermission = async () => {
        localStorage.setItem("e2e-asks", String(Number(localStorage.getItem("e2e-asks") ?? 0) + 1));
        if (state() === "default") localStorage.setItem("e2e-permission", "granted");
        return state();
      };
      const SUB = "e2e-fake-sub";
      const sub = () => ({
        endpoint,
        expirationTime: null,
        options: { applicationServerKey: null, userVisibleOnly: true },
        toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh, auth } }),
        unsubscribe: async () => (localStorage.removeItem(SUB), true),
      });
      PushManager.prototype.getSubscription = async () => (localStorage.getItem(SUB) ? sub() : null);
      PushManager.prototype.subscribe = async () => (localStorage.setItem(SUB, "1"), sub());
    },
    { endpoint, p256dh: keys.p256dh, auth: keys.authB64, permission, local },
  );
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { ctx, page, keys, endpoint, path: new URL(endpoint).pathname, errors };
}
const shows = async (page, name = DIALOG, ms = 4000) =>
  page.getByRole("dialog", { name }).waitFor({ timeout: ms }).then(() => true, () => false);
const asks = (page) => page.evaluate(() => Number(localStorage.getItem("e2e-asks") ?? 0));
const local = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("bredda-push") ?? "null"));
const rowsFor = async (endpoint) => (await db.query(`SELECT "userId", "sessionId" FROM "PushSubscription" WHERE endpoint=$1`, [endpoint])).rows;
const userId = async (three) => (await db.query(`SELECT id FROM "User" WHERE phone=$1`, [e164(three)])).rows[0].id;
const sessionsOf = async (id) => (await db.query(`SELECT id FROM "Session" WHERE "userId"=$1 ORDER BY "createdAt" DESC`, [id])).rows.map((r) => r.id);
const TODAY = lagosToday();

/**
 * How the Phone reminders switch looks once its animation has finished: where the knob is and
 * whether the track is the "on" red (brand-700) or the "off" grey (stone-300).
 */
async function switchLook(page) {
  await page.waitForTimeout(600);
  return page.evaluate(() => {
    const track = document.querySelector('button[role="switch"][aria-labelledby="push-label"] > span[aria-hidden]');
    const knob = track.firstElementChild;
    const t = track.getBoundingClientRect();
    const k = knob.getBoundingClientRect();
    const paint = (v) => {
      const probe = document.createElement("span");
      probe.style.backgroundColor = v;
      document.body.append(probe);
      const c = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return c;
    };
    const bg = getComputedStyle(track).backgroundColor;
    const colour = bg === paint("var(--color-brand-700)") ? "on" : bg === paint("var(--color-stone-300)") ? "off" : bg;
    const knobRight = k.left + k.width / 2 > t.left + t.width / 2;
    return { knobRight, colour, knobLeft: Math.round(k.left - t.left), trackWidth: Math.round(t.width) };
  });
}

// ---- 4a. After a crossing, Later, once on Today, Yes, Settings, log out and in, another farmer
{
  const P = await pushPhone({}, { ip: "10.26.0.1" });
  const { page: p } = P;
  await signUp(p, phone("141"), "2468");
  const rosie = await addAnimal(p, db, { name: "Rosie", tag: "R-141" });
  await p.goto(`${BASE}/today`);
  check(!(await shows(p, DIALOG, 2500)), "Today with no jobs yet: not offered");
  check((await asks(p)) === 0, "the phone's permission box is never opened by itself");

  await logEvent(p, rosie, "Served");
  check(await shows(p), "after a crossing is saved: \"Bredda will remind you\"");
  const dialog = p.getByRole("dialog", { name: DIALOG });
  check(await dialog.getByRole("button", { name: "Yes, remind me" }).isVisible(), "a big \"Yes, remind me\"");
  const yesBox = await dialog.getByRole("button", { name: "Yes, remind me" }).boundingBox();
  const laterBox = await dialog.getByRole("button", { name: "Later" }).boundingBox();
  check(yesBox.height >= 60 && laterBox.height < yesBox.height, "Yes is big, Later is small", { yes: yesBox.height, later: laterBox.height });
  check(await dialog.locator("svg").first().isVisible(), "with a picture");
  check((await asks(p)) === 0, "screen shown: still no permission box");
  await shot(p, "push-ask-pixel7");
  await dialog.getByRole("button", { name: "Later" }).click();
  check(!(await dialog.isVisible()) && (await local(p)).later === 1, "Later: closes, counted", await local(p));

  // Once on Today, now that a job is coming up.
  await p.goto(`${BASE}/today`);
  check(await shows(p), "Today with a job coming up: offered once");
  await p.getByRole("dialog", { name: DIALOG }).getByRole("button", { name: "Yes, remind me" }).click();
  await p.getByRole("heading", { name: "Reminders are on" }).waitFor();
  check((await asks(p)) === 1, "the permission box opened only after Yes", await asks(p));
  const u1 = await userId("141");
  const [s1] = await sessionsOf(u1);
  const rows1 = await rowsFor(P.endpoint);
  check(rows1.length === 1 && rows1[0].userId === u1 && rows1[0].sessionId === s1, "this phone is saved for this farmer and this login", rows1);
  await shot(p, "push-on-pixel7");
  await p.getByRole("button", { name: "Done" }).click();
  await p.goto(`${BASE}/today`);
  check(!(await shows(p, DIALOG, 2500)), "reminders on: not offered again");

  // Settings: switch, test, off and on.
  await p.goto(`${BASE}/settings`);
  const sw = p.getByRole("switch", { name: "Phone reminders" });
  await sw.waitFor();
  check((await sw.getAttribute("aria-checked")) === "true", "Settings: Phone reminders On");
  await clearPush();
  await p.getByRole("button", { name: "Send me a test", exact: true }).click();
  await p.getByText("Sent. It should arrive in a few seconds.").waitFor();
  const test = (await pushMessages()).filter((m) => m.path === P.path).map((m) => openPush(P.keys, m.body));
  check(test.length === 1 && test[0].body === "This is a test. Reminders are on for this phone.", "Send me a test: it comes to this phone", test);
  const testRaw = (await pushMessages()).filter((m) => m.path === P.path)[0];
  check(likeEveryMessage(testRaw), "Send me a test: the same settings as the real reminders", { ttl: testRaw?.ttl, expected: secondsLeftToday(), urgency: testRaw?.urgency });
  const lastSent = (await db.query(`SELECT extract(epoch FROM (now() AT TIME ZONE 'UTC') - "lastSentAt") AS age FROM "PushSubscription" WHERE endpoint=$1`, [P.endpoint])).rows[0]?.age;
  check(lastSent !== null && lastSent !== undefined && Math.abs(Number(lastSent)) < 60, "Send me a test: this phone's \"last sent\" is updated (seconds ago)", lastSent);
  check((await deliveriesFor(u1)).some((d) => d.kind === "TEST" && d.result === "SENT"), "Send me a test: recorded as a test");

  // "Send me a test alarm": this phone only, about 10 seconds later, the birth alarm's own settings.
  {
    await clearPush();
    const sendsBefore = (await sendsFor(u1)).length;
    const tapped = Date.now();
    await p.getByRole("button", { name: "Send me a test alarm" }).click();
    await p.getByText("Lock your phone now. It will ring in 10 seconds.").waitFor();
    await p.waitForTimeout(3000);
    check((await pushMessages()).filter((m) => m.path === P.path).length === 0, "test alarm: nothing yet a few seconds after the tap");
    let raw = null;
    for (let i = 0; i < 60 && !raw; i++) {
      await p.waitForTimeout(250);
      raw = (await pushMessages()).filter((m) => m.path === P.path)[0] ?? null;
    }
    const waited = Date.now() - tapped;
    const alarm = raw && openPush(P.keys, raw.body);
    check(alarm?.body === "URGENT: This is a test. Your birth alarm works." && alarm.urgent === true && alarm.tag === "bredda-birth-test", "test alarm: URGENT, urgent like the real birth alarm, its own tag", alarm);
    check(likeEveryMessage(raw), "test alarm: high urgency, kept until midnight, like the real one", { ttl: raw?.ttl, urgency: raw?.urgency });
    check(waited >= 9500 && waited < 20000, "test alarm: about 10 seconds after the tap", waited);
    check((await pushMessages()).length === 1, "test alarm: this phone only", (await pushMessages()).length);
    check((await sendsFor(u1)).length === sendsBefore, "test alarm: not a reminder sent (not in Messages)");
  }
  await shot(p, "push-settings-on-pixel7");
  const onLook = await switchLook(p);
  check(onLook.knobRight && onLook.colour === "on", "switch On looks on: knob on the right, dark red", onLook);
  check(await p.getByRole("heading", { name: "On your phone" }).isVisible(), "Android, not installed: the install card is still there");
  await sw.click();
  await p.getByText("Saved. Reminders are off for this phone.").waitFor();
  check((await rowsFor(P.endpoint)).length === 0 && (await sw.getAttribute("aria-checked")) === "false", "switch off: this phone removed");
  await p.getByRole("button", { name: "Send me a test alarm" }).click();
  await p.getByText("Phone reminders are off on this phone. Turn them on first, above.").waitFor();
  check(true, "test alarm with phone reminders off: turn them on first");
  const offLook = await switchLook(p);
  check(!offLook.knobRight && offLook.colour === "off", "switch Off looks off once it settles: knob on the left, grey", offLook);
  await shot(p, "push-settings-off-pixel7");
  await sw.click();
  await p.getByText("Saved. Reminders are on for this phone.").waitFor();
  check((await rowsFor(P.endpoint)).length === 1 && (await asks(p)) === 1, "switch on again: saved, no new permission box");
  const onAgain = await switchLook(p);
  check(onAgain.knobRight && onAgain.colour === "on", "switch On again: knob back on the right, dark red", onAgain);

  // A message is shown by the service worker with its link (delivered through DevTools).
  {
    const cdp = await P.ctx.newCDPSession(p);
    const regId = new Promise((resolve) =>
      cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
        const r = registrations.find((x) => x.scopeURL === `${BASE}/` && !x.isDeleted);
        if (r) resolve(r.registrationId);
      }),
    );
    await cdp.send("ServiceWorker.enable");
    const id = await Promise.race([regId, new Promise((r) => setTimeout(() => r(null), 5000))]);
    if (id) {
      await cdp.send("ServiceWorker.deliverPushMessage", {
        origin: BASE,
        registrationId: id,
        data: JSON.stringify({ title: "Bredda", body: "Check Rosie for heat today", url: `/animals/${rosie}`, tag: "bredda-e2e" }),
      });
      await p.waitForTimeout(1000);
      const shown = await p.evaluate(async () =>
        (await (await navigator.serviceWorker.ready).getNotifications()).map((x) => ({ title: x.title, body: x.body, url: x.data?.url, tag: x.tag })),
      );
      check(
        shown.some((x) => x.title === "Bredda" && x.body === "Check Rosie for heat today" && x.url === `/animals/${rosie}` && x.tag === "bredda-e2e"),
        "the phone shows the message, with the animal's page as its link",
        shown,
      );

      // The birth alarm: stays on screen until tapped, rings again for each of the day's messages.
      await cdp.send("ServiceWorker.deliverPushMessage", {
        origin: BASE,
        registrationId: id,
        data: JSON.stringify({ title: "Bredda", body: "URGENT: Has Rosie given birth?", url: `/animals/${rosie}`, tag: "bredda-birth-e2e", urgent: true }),
      });
      await p.waitForTimeout(1000);
      const urgent = await p.evaluate(async () =>
        (await (await navigator.serviceWorker.ready).getNotifications()).filter((x) => x.tag === "bredda-birth-e2e").map((x) => ({ body: x.body, requireInteraction: x.requireInteraction, renotify: x.renotify, silent: x.silent })),
      );
      check(urgent.length === 1 && urgent[0].body === "URGENT: Has Rosie given birth?" && urgent[0].requireInteraction === true && urgent[0].renotify === true && urgent[0].silent !== true, "birth alarm on the phone: stays until tapped, rings again, never silent", urgent);
      const ordinary = await p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).filter((x) => x.tag === "bredda-e2e").map((x) => x.requireInteraction));
      check(ordinary.length === 1 && ordinary[0] === false, "an ordinary reminder does not stay on screen", ordinary);

      // "Shown": the worker sends the message's token back after showing it.
      const { createHash, randomBytes } = await import("node:crypto");
      const phoneRow = (await db.query(`SELECT id FROM "PushSubscription" WHERE endpoint=$1`, [P.endpoint])).rows[0].id;
      const record = async (kind) => {
        const token = randomBytes(16).toString("hex");
        const id = `e2e_delivery_${randomBytes(6).toString("hex")}`;
        await db.query(`INSERT INTO "PushDelivery" (id, "tokenHash", "userId", "phoneId", kind, result) VALUES ($1, $2, $3, $4, $5, 'SENT')`, [id, createHash("sha256").update(token).digest("hex"), u1, phoneRow, kind]);
        return { id, token, shownAt: async () => (await db.query(`SELECT "shownAt" FROM "PushDelivery" WHERE id=$1`, [id])).rows[0].shownAt };
      };
      const tags = async () => p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((x) => x.tag));
      const morning = await record("MORNING");
      await cdp.send("ServiceWorker.deliverPushMessage", {
        origin: BASE,
        registrationId: id,
        data: JSON.stringify({ title: "Bredda", body: "Check Rosie for heat today", url: "/today", tag: "bredda-e2e-shown", shown: morning.token }),
      });
      let at = null;
      for (let i = 0; i < 20 && !at; i++) { await p.waitForTimeout(250); at = await morning.shownAt(); }
      check((await tags()).includes("bredda-e2e-shown") && at !== null, "shown on the phone: the record says when", { at, tags: await tags() });

      // No network when it arrives: still shown, just not recorded.
      const offline = await record("EVENING");
      await P.ctx.setOffline(true);
      await cdp.send("ServiceWorker.deliverPushMessage", {
        origin: BASE,
        registrationId: id,
        data: JSON.stringify({ title: "Bredda", body: "Did you check Rosie for heat today?", url: "/today", tag: "bredda-e2e-offline", shown: offline.token }),
      });
      await p.waitForTimeout(1500);
      const offlineTags = await tags();
      await P.ctx.setOffline(false);
      await p.waitForTimeout(500);
      check(offlineTags.includes("bredda-e2e-offline") && (await offline.shownAt()) === null, "saving \"shown\" fails (offline): the notification still shows", { tags: offlineTags, shownAt: await offline.shownAt() });

      // Nobody can mark a message without its token, and nothing is ever read back.
      const other = await record("MORNING");
      const post = (body) => fetch(`${BASE}/api/push/shown`, { method: "POST", headers: { "content-type": "application/json" }, body });
      const answers = [];
      for (const body of [JSON.stringify({ token: randomBytes(16).toString("hex") }), JSON.stringify({ token: createHash("sha256").update(other.token).digest("hex") }), "not json", JSON.stringify({ token: other.id })]) {
        const r = await post(body);
        answers.push(`${r.status}:${(await r.text()).length}`);
      }
      check(answers.every((a) => a === "204:0") && (await other.shownAt()) === null, "a guessed token, the stored hash or junk: nothing marked, nothing told", answers);
      const right = await post(JSON.stringify({ token: other.token }));
      check(right.status === 204 && (await right.text()) === "" && (await other.shownAt()) !== null, "the right token: marked, and the answer is the same empty 204");
      const firstAt = await other.shownAt();
      await post(JSON.stringify({ token: other.token }));
      check(String(await other.shownAt()) === String(firstAt), "sent again: the first \"shown\" time is kept");
    } else check(false, "service worker found for the message test");
  }

  // Log out: nothing more goes to this phone for this farmer.
  await p.goto(`${BASE}/settings`);
  await p.getByRole("main").getByRole("button", { name: "Log out" }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/settings"));
  check((await rowsFor(P.endpoint)).length === 0, "log out: this phone stops getting reminders at once");

  // Log in again: one tap to turn it back on.
  await logIn(p, phone("141"), "2468");
  check(await shows(p), "log in again on a phone where reminders were on: offered again");
  await p.getByRole("dialog", { name: DIALOG }).getByRole("button", { name: "Yes, remind me" }).click();
  await p.getByRole("heading", { name: "Reminders are on" }).waitFor();
  const [s1b] = await sessionsOf(u1);
  const rows2 = await rowsFor(P.endpoint);
  check(rows2.length === 1 && rows2[0].sessionId === s1b && s1b !== s1, "one tap: on again, for the new login", rows2);
  check((await asks(p)) === 1, "…without the permission box again");
  await p.getByRole("button", { name: "Done" }).click();

  // Another farmer on the same phone.
  await p.goto(`${BASE}/settings`);
  await p.getByRole("main").getByRole("button", { name: "Log out" }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/settings"));
  check((await rowsFor(P.endpoint)).length === 0, "first farmer logged out: the phone is no longer theirs");
  await signUp(p, phone("142"), "1357");
  await addAnimal(p, db, { name: "Zainab", tag: "Z-142" });
  await p.goto(`${BASE}/today`);
  check(await shows(p), "another farmer on that phone: offered to them");
  await p.getByRole("dialog", { name: DIALOG }).getByRole("button", { name: "Yes, remind me" }).click();
  await p.getByRole("heading", { name: "Reminders are on" }).waitFor();
  const u2 = await userId("142");
  const rows3 = await rowsFor(P.endpoint);
  check(rows3.length === 1 && rows3[0].userId === u2, "the phone belongs only to the farmer now logged in", rows3);
  check((await db.query(`SELECT count(*) n FROM "PushSubscription" WHERE "userId"=$1`, [u1])).rows[0].n === "0", "the first farmer has no phone left");
  // The first farmer's job today must not reach this phone.
  await makeJob(db, rosie, "HEAT_CHECK", TODAY);
  await clearPush();
  await runCron(BASE, "push-morning");
  const leaked = (await pushMessages()).filter((m) => m.path === P.path).map((m) => openPush(P.keys, m.body));
  check(!leaked.some((m) => m.body.includes("Rosie")), "the first farmer's reminders do not come to this phone", leaked);
  check(P.errors.length === 0, "no page errors", P.errors);
  await P.ctx.close();
}

// ---- 4b. Later at most 3 times
{
  const P = await pushPhone({}, { ip: "10.26.0.2", local: { "bredda-push": { later: 2, todayShown: true, wasOn: false } } });
  const { page: p } = P;
  await signUp(p, phone("143"), "2468");
  const id = await addAnimal(p, db, { name: "Folake", tag: "F-143" });
  await logEvent(p, id, "Served");
  check(await shows(p), "3rd time: still offered");
  await p.getByRole("dialog", { name: DIALOG }).getByRole("button", { name: "Later" }).click();
  await logEvent(p, id, "Served");
  check(!(await shows(p, DIALOG, 3000)), "after the 3rd Later: never offered again", await local(p));
  await P.ctx.close();
}

// ---- 4c. The install guide comes first, never at the same time
{
  const P = await pushPhone({}, { ip: "10.26.0.3", installGuide: true });
  const { page: p } = P;
  await signUp(p, phone("144"), "2468");
  const id = await addAnimal(p, db, { name: "Halima", tag: "H-144" });
  // On the animals list, the install guide shows after the first animal: say Later there first?
  // No: go straight to Today with a job waiting.
  await makeJob(db, id, "HEAT_CHECK", TODAY);
  await p.goto(`${BASE}/today`);
  check(await shows(p, GUIDE), "install guide due: it shows on Today");
  await p.waitForTimeout(2500);
  check((await p.getByRole("dialog", { name: DIALOG }).count()) === 0, "…and the reminder screen does not show with it");
  await p.getByRole("dialog", { name: GUIDE }).getByRole("button", { name: "Later" }).click();
  await p.goto(`${BASE}/today`);
  check(await shows(p), "install guide put off: the reminder screen on the next visit");
  check((await p.getByRole("dialog", { name: GUIDE }).count()) === 0, "…by itself");
  await P.ctx.close();
}

// ---- 4d. Blocked
{
  const P = await pushPhone({}, { ip: "10.26.0.4", permission: "denied" });
  const { page: p } = P;
  await signUp(p, phone("145"), "2468");
  const id = await addAnimal(p, db, { name: "Ijeoma", tag: "I-145" });
  await logEvent(p, id, "Served");
  check(!(await shows(p, DIALOG, 3000)), "reminders blocked: the screen is not offered");
  await p.goto(`${BASE}/settings`);
  await p.getByText("Blocked on this phone").waitFor();
  check(await p.getByText("To turn them back on:").isVisible(), "Settings: blocked, with how to turn them back on");
  check((await p.getByRole("switch", { name: "Phone reminders" }).count()) === 0, "Settings: no switch while blocked");
  const steps = await p.locator("ol li").evaluateAll((lis) => lis.map((li) => ({ text: li.innerText.replace(/\s+/g, " ").trim(), picture: !!li.querySelector("svg") })));
  check(steps.length === 4 && steps.every((x) => x.picture), "blocked: 4 steps, each with a picture", steps);
  check(steps.every((x) => x.text.split(" ").length <= 8), "blocked: short words on each step", steps.map((x) => x.text));
  await shot(p, "push-settings-blocked-pixel7");
  await P.ctx.close();
}

// ---- 4e. iPhone in Safari: the install guide first
{
  const iphone = devices["iPhone 13"];
  const P = await pushPhone(
    { userAgent: iphone.userAgent, viewport: iphone.viewport, deviceScaleFactor: iphone.deviceScaleFactor, isMobile: true, hasTouch: true },
    { ip: "10.26.0.5", local: { "bredda-install": { later: 1, nextAt: Date.now() + 30 * 864e5 } } },
  );
  const { page: p } = P;
  await signUp(p, phone("146"), "2468");
  const id = await addAnimal(p, db, { name: "Jide", tag: "J-146" });
  await logEvent(p, id, "Served");
  check(await shows(p, GUIDE), "iPhone, not installed: a crossing opens the install guide instead");
  check((await p.getByRole("dialog", { name: DIALOG }).count()) === 0, "…not the reminder screen");
  await shot(p, "push-iphone-install-first");
  await p.getByRole("dialog", { name: GUIDE }).getByRole("button", { name: "Later" }).click();
  await p.goto(`${BASE}/settings`);
  await p.getByText("On iPhone, put Bredda on your home screen first.").waitFor();
  check(true, "iPhone Settings: put Bredda on the home screen first");
  await p.waitForTimeout(800);
  check((await p.getByRole("button", { name: "Put Bredda on your phone" }).count()) === 1, "iPhone Settings: one install button, in the reminders card");
  check((await p.getByRole("heading", { name: "On your phone" }).count()) === 0, "iPhone Settings: the lower install card is dropped");
  await shot(p, "push-settings-iphone");
  await P.ctx.close();
}

// ---- 4f. Small phone screenshot of the screen
{
  const P = await pushPhone(SMALL_PHONE, { ip: "10.26.0.6" });
  const { page: p } = P;
  await signUp(p, phone("147"), "2468");
  const id = await addAnimal(p, db, { name: "Kike", tag: "K-147" });
  await logEvent(p, id, "Served");
  check(await shows(p), "360x640: offered after a crossing");
  const fits = await p.evaluate(() => {
    const d = document.querySelector("dialog[open]");
    const buttons = [...d.querySelectorAll("button")].map((x) => x.getBoundingClientRect());
    return { scroll: d.scrollHeight > d.clientHeight + 1, out: buttons.filter((r) => r.bottom > innerHeight || r.top < 0).length };
  });
  check(!fits.scroll && fits.out === 0, "360x640: everything fits, no scrolling", fits);
  await shot(p, "push-ask-360x640");
  await P.ctx.close();
}

// =============================================================================================
// 6. scripts/push-me.ts: your own morning reminder, one account only, never anyone else
// =============================================================================================
{
  const { spawnSync } = await import("node:child_process");
  const ROOT = new URL("../../", import.meta.url).pathname;
  /** Runs the script as a farmer would, typing `typed` at its question. */
  const pushMe = (who, typed = "send\n") => {
    const r = spawnSync("npx", ["tsx", "scripts/push-me.ts", ...[who].flat()], {
      cwd: ROOT,
      input: typed,
      encoding: "utf8",
      env: {
        ...process.env,
        DATABASE_URL: process.env.E2E_DATABASE_URL,
        DATABASE_URL_UNPOOLED: process.env.E2E_DATABASE_URL,
        VAPID_PUBLIC_KEY: process.env.E2E_VAPID_PUBLIC_KEY,
        VAPID_PRIVATE_KEY: process.env.E2E_VAPID_PRIVATE_KEY,
        VAPID_SUBJECT: "https://bredda.test",
        PUSH_TEST_ORIGIN: process.env.E2E_PUSH_TEST_ORIGIN,
        BREDDA_DB_TARGET: "",
      },
    });
    return `${r.stdout}${r.stderr}`;
  };
  const T = lagosToday();
  const me = await farmer();
  await makeJob(db, await makeAnimal(db, me.userId, { name: "Tall_pig" }), "HEAT_CHECK", T);
  const other = await farmer(); // also has a job due today and a phone: must get nothing
  await makeJob(db, await makeAnimal(db, other.userId, { name: "Other" }), "HEAT_CHECK", T);
  const idle = await farmer(); // a phone, but no job
  await makeAnimal(db, idle.userId, { name: "Quiet" });
  const meNumber = (await db.query(`SELECT phone FROM "User" WHERE id=$1`, [me.userId])).rows[0].phone;
  const idleNumber = (await db.query(`SELECT phone FROM "User" WHERE id=$1`, [idle.userId])).rows[0].phone;
  const local = (e) => `0${e.slice(4)}`;

  await clearPush();
  // The ways you can name yourself: number in parts, Gmail, or both (the same account only).
  await db.query(`UPDATE "User" SET "googleEmail"='me.farmer@gmail.com' WHERE id=$1`, [me.userId]);
  await db.query(`UPDATE "User" SET "googleEmail"='other.farmer@gmail.com' WHERE id=$1`, [other.userId]);
  const spaced = local(meNumber).replace(/^(\d{4})(\d{3})(\d{4})$/, "$1 $2 $3").split(" ");
  for (const [label, who] of [["number in parts", spaced], ["Gmail", "me.farmer@gmail.com"], ["number and Gmail", [...spaced, "me.farmer@gmail.com"]]]) {
    const o = pushMe(who, "no\n");
    check(o.includes("Job due:  yes") && o.includes("NOT SENT: you did not type send"), `push:me finds you by ${label}`, o.split("\n").slice(-3).join(" / "));
  }
  let out = pushMe([...spaced, "other.farmer@gmail.com"], "no\n");
  check(out.includes("are two different accounts") && !out.includes("Job due"), "push:me: number and someone else's Gmail refused", out.split("\n").slice(-2).join(" / "));
  out = pushMe([], "no\n");
  check(out.includes("Usage:"), "push:me with nothing: shows how to use it");
  check((await pushMessages()).length === 0, "none of these sent anything");
  out = pushMe(local(meNumber), "no\n");
  check(out.includes("Job due:  yes") && out.includes(dailyMessage("Check Tall_pig for heat today", "check Tall_pig for heat")), "push:me shows the job due", out);
  check(out.includes("1 registered, 1 with a valid login") && out.includes("morning reminder not sent yet"), "push:me shows devices and today's state", out);
  check(out.includes("NOT SENT: you did not type send") && (await pushMessages()).length === 0, "push:me: nothing sent without typing send");
  check(!/BEGIN|PRIVATE|VAPID_PRIVATE_KEY=|127\.0\.0\.1:\d+\/push|https:\/\/127/.test(out) && !out.includes(process.env.E2E_VAPID_PRIVATE_KEY) && !out.includes(process.env.E2E_VAPID_PUBLIC_KEY), "push:me prints no keys or push addresses");

  out = pushMe(local(meNumber));
  check(out.includes("Sent to 1 device(s)"), "push:me sends after typing send", out.split("\n").slice(-4).join(" / "));
  check((await inbox(me.phone)).map((m) => m.data.body).join() === dailyMessage("Check Tall_pig for heat today", "check Tall_pig for heat"), "my phone got the 7am message", (await inbox(me.phone)).map((m) => m.data.body));
  check((await inbox(other.phone)).length === 0 && (await sendsFor(other.userId)).length === 0, "the other farmer got nothing and has no record");
  check((await pushMessages()).length === 1, "exactly one message went out in all", (await pushMessages()).length);

  out = pushMe(local(meNumber));
  check(out.includes("ALREADY SENT") && out.includes("NOT SENT: today's morning reminder was already sent") && (await pushMessages()).length === 1, "push:me twice: says already sent, sends nothing");
  out = pushMe(local(idleNumber));
  check(out.includes("NOT SENT: you have no job due") && (await pushMessages()).length === 1, "push:me with no job: says why, sends nothing", out.split("\n").slice(-2).join(" / "));

  // The 6pm reminder still comes.
  await runCron(BASE, "push-evening");
  check((await inbox(me.phone)).some((m) => m.data.body === "Did you check Tall_pig for heat today?"), "6pm reminder still comes after push:me", (await inbox(me.phone)).map((m) => m.data.body));
}

// =============================================================================================
// 7. scripts/push-text.ts: one message you write, to your own iPhone only
// =============================================================================================
{
  const { spawnSync } = await import("node:child_process");
  const ROOT = new URL("../../", import.meta.url).pathname;
  const pushText = (args, typed = "send\n") => {
    const r = spawnSync("npx", ["tsx", "scripts/push-text.ts", ...args], {
      cwd: ROOT,
      input: typed,
      encoding: "utf8",
      env: {
        ...process.env,
        DATABASE_URL: process.env.E2E_DATABASE_URL,
        DATABASE_URL_UNPOOLED: process.env.E2E_DATABASE_URL,
        VAPID_PUBLIC_KEY: process.env.E2E_VAPID_PUBLIC_KEY,
        VAPID_PRIVATE_KEY: process.env.E2E_VAPID_PRIVATE_KEY,
        VAPID_SUBJECT: "https://bredda.test",
        PUSH_TEST_ORIGIN: process.env.E2E_PUSH_TEST_ORIGIN,
        BREDDA_DB_TARGET: "",
      },
    });
    return `${r.stdout}${r.stderr}`;
  };
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";
  const device = async (f, kind, ua) => {
    const ph = await makePhone(db, f, kind);
    await db.query(`UPDATE "PushSubscription" SET "userAgent"=$2 WHERE id=$1`, [ph.phoneId, ua]);
    return ph;
  };
  const T = lagosToday();
  const me = await makeFarmer(db, e164("191"));
  const iphone = await device(me, "apple", IPHONE);
  const laptop = await device(me, "apple", MAC); // Safari on a Mac also goes through Apple
  await makeJob(db, await makeAnimal(db, me.userId, { name: "JJ" }), "HEAT_CHECK", T);
  const other = await makeFarmer(db, e164("192"));
  const otherIphone = await device(other, "apple", IPHONE);
  const local = (e) => `0${e.slice(4)}`;
  const number = local(e164("191")).replace(/^(\d{4})(\d{3})(\d{4})$/, "$1 $2 $3").split(" ");

  await clearPush();
  let out = pushText([...number, "Check", "on", "JJ"], "no\n");
  check(out.includes("2 with reminders on; 1 of them an iPhone") && out.includes(`iPhone ${iphone.phoneId.slice(-6).toLowerCase()}`), "push:text shows the one iPhone it will use", out);
  check(out.includes("NOT SENT: you did not type send") && (await pushMessages()).length === 0, "push:text: nothing sent without typing send");
  check(!/BEGIN|PRIVATE|127\.0\.0\.1:\d+\/|https:\/\/127/.test(out) && !out.includes(process.env.E2E_VAPID_PRIVATE_KEY) && !out.includes(process.env.E2E_VAPID_PUBLIC_KEY), "push:text prints no keys or push addresses");

  out = pushText([...number, "Check", "on", "JJ"]);
  check(/Apple answered: 201 \(accepted\)/.test(out), "push:text prints Apple's answer", out.split("\n").slice(-3).join(" / "));
  const got = await inbox(iphone);
  check(got.length === 1 && got[0].data.title === "Bredda" && got[0].data.body === "Check on JJ" && got[0].data.url === "/today", "the iPhone got: Bredda, Check on JJ", got.map((m) => m.data));
  check(likeEveryMessage(got[0]) && got[0]?.vapid, "sent like the 7am reminder: until midnight in Lagos, high urgency, signed", { ttl: got[0]?.ttl, expected: secondsLeftToday(), urgency: got[0]?.urgency });
  check(/^bredda-message-\d+$/.test(got[0]?.data.tag ?? "") , "its own tag (not the morning or evening one)", got[0]?.data.tag);
  check((await inbox(laptop)).length === 0 && (await inbox(otherIphone)).length === 0 && (await pushMessages()).length === 1, "not the laptop, not anyone else: one message in all");
  check((await sendsFor(me.userId)).length === 0, "not recorded as a morning or evening reminder");

  await runCron(BASE, "push-evening");
  check((await inbox(iphone)).some((m) => m.data.body === "Did you check JJ for heat today?"), "the 6pm reminder still comes", (await inbox(iphone)).map((m) => m.data.body));

  // Two iPhones: it asks which one, and sends to that one only.
  const iphone2 = await device(me, "apple", IPHONE);
  await clearPush();
  out = pushText([...number, "Hello"]);
  check(out.includes("NOT SENT: 2 iPhones") && (await pushMessages()).length === 0, "two iPhones: asks which, sends nothing", out.split("\n").slice(-2).join(" / "));
  out = pushText([...number, "--phone", iphone2.phoneId.slice(-6), "Hello"]);
  check((await inbox(iphone2)).length === 1 && (await pushMessages()).length === 1, "--phone: only that iPhone", out.split("\n").slice(-3).join(" / "));

  // No iPhone, and nothing to send.
  const laptopOnly = await makeFarmer(db, e164("193"));
  await device(laptopOnly, "apple", MAC);
  out = pushText([...local(e164("193")).split(" "), "Hi"]);
  check(out.includes("NOT SENT: no iPhone"), "only a laptop: refused", out.split("\n").slice(-2).join(" / "));
  check(pushText([...number]).includes("Usage:"), "no text: shows how to use it");
}

// =============================================================================================
// 8. reminder:check shows each message's "sent" and "shown" times, per phone
// =============================================================================================
{
  const { spawnSync } = await import("node:child_process");
  const ROOT = new URL("../../", import.meta.url).pathname;
  const r = spawnSync("npx", ["tsx", "scripts/reminder-check.ts", ...phone("141").split(" ")], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, DATABASE_URL: process.env.E2E_DATABASE_URL, DATABASE_URL_UNPOOLED: process.env.E2E_DATABASE_URL, BREDDA_DB_TARGET: "" },
  });
  const out = `${r.stdout}${r.stderr}`;
  const lines = out.split("\n").filter((l) => /^\s+(MORNING|EVENING|TEST)\s/.test(l));
  check(lines.some((l) => /MORNING .*sent .*\(accepted\); shown \d/.test(l)), "reminder:check: a message shown, with its time", lines);
  check(lines.some((l) => /EVENING .*sent .*\(accepted\); NOT shown/.test(l)), "reminder:check: a message not shown says so", lines);
  check(lines.some((l) => /TEST .*sent .*\(accepted\)/.test(l)), "reminder:check: the test is listed too", lines);
  check(!/https?:\/\/127|\/push\/|tokenHash|[a-f0-9]{64}/.test(out), "reminder:check prints no push address or token", out.slice(0, 200));
}

// =============================================================================================
// 9. Birth alarm: 3 urgent messages (7am, about 1pm, 6pm) on "Get ready for birth" day, the birth
//    date and every day late, until answered that day. Other jobs stay in the ordinary message.
// =============================================================================================
{
  const T = lagosToday();
  const urgentFor = async (f) => (await inbox(f.phone)).filter((m) => m.data.urgent === true).map((m) => m.data.body);
  const ordinaryFor = async (f) => (await inbox(f.phone)).filter((m) => m.data.urgent !== true).map((m) => m.data.body);
  /** A pig crossed `daysAgo` days ago (pigs: born 114 days after, "Get ready" 7 days before). */
  async function sow(f, name, daysAgo, opts = {}) {
    const id = await makeAnimal(db, f.userId, { name });
    await makeEvent(db, id, "SERVED", addDays(T, -daysAgo));
    const job = await makeJob(db, id, "BIRTH_DUE", addDays(T, 107 - daysAgo), opts);
    return { id, job };
  }
  const a = await farmerAt("171"); // "Get ready" today, and a heat check today
  const joy = await sow(a, "Joy", 107);
  await makeJob(db, await makeAnimal(db, a.userId, { name: "Kiki" }), "HEAT_CHECK", T);
  const bf = await farmerAt("172"); // birth 3 days late, "Get ready" already done
  const bo = await sow(bf, "Bo", 117, { status: "DONE" });
  const c = await farmerAt("173"); // the same, birth alarm off
  await sow(c, "Ci", 117, { status: "DONE" });
  await db.query(`UPDATE "User" SET "birthAlarm"=false WHERE id=$1`, [c.userId]);
  const d = await farmerAt("174"); // two births late
  await sow(d, "Dee", 118, { status: "DONE" });
  await sow(d, "Dot", 115, { status: "DONE" });
  const e = await farmerAt("175"); // her birth date is today
  const ebi = await sow(e, "Ebi", 114, { status: "DONE" });
  const g = await farmerAt("176"); // birth in 3 days, "Get ready" done: not an alarm day
  await sow(g, "Gold", 111, { status: "DONE" });

  await clearPush();
  const morning = await runCron(BASE, "push-morning");
  check(morning.status === 200 && morning.body.birthAlarm?.sent >= 4, "7am: the birth alarm ran with the morning job", morning.body?.birthAlarm);
  const ja = (await inbox(a.phone)).find((m) => m.data.urgent);
  check(ja?.data.body === "URGENT: Get ready, Joy is due in 7 days" && ja.data.url === `/animals/${joy.id}` && ja.data.tag === `bredda-birth-${T}` && likeEveryMessage(ja), "Get ready day: URGENT, opens her page, high urgency, kept until midnight", ja?.data);
  check((await ordinaryFor(a)).join() === dailyMessage("Check Kiki for heat today", "check Kiki for heat"), "the other job stays in the ordinary message, without the birth", await ordinaryFor(a));
  check((await urgentFor(bf)).join() === "URGENT: Has Bo given birth?" && (await ordinaryFor(bf)).length === 0, "birth 3 days late: URGENT: Has Bo given birth?, no second message about it", await inbox(bf.phone).then((m) => m.map((x) => x.data.body)));
  check((await urgentFor(c)).length === 0 && (await ordinaryFor(c)).join() === "Has Ci given birth?", "birth alarm off: only the ordinary reminder", await inbox(c.phone).then((m) => m.map((x) => x.data.body)));
  check((await urgentFor(d)).join() === "URGENT: Has Dee given birth? 1 more birth needs you." && (await inbox(d.phone))[0]?.data.url === "/today", "two births: the latest named, 1 more, opens Today", await urgentFor(d));
  check((await urgentFor(e)).join() === "URGENT: Has Ebi given birth?", "her birth date: URGENT: Has Ebi given birth?", await urgentFor(e));
  check((await inbox(g.phone)).length === 0, "birth in 3 days, Get ready done: no alarm", await inbox(g.phone).then((m) => m.map((x) => x.data.body)));
  check((await deliveriesFor(bf.userId)).some((x) => x.kind === "BIRTH_ALARM"), "recorded as a birth alarm (for sent and shown)", await deliveriesFor(bf.userId));

  // About 1pm: again, for everyone not answered yet. Never twice for one run.
  check((await runCron(BASE, "birth-alarm", "wrong")).status === 401, "1pm job: refused without Vercel Cron's secret");
  const midday = await runCron(BASE, "birth-alarm");
  check(midday.status === 200 && midday.body.date === T, "1pm: the birth alarm job ran", midday.body);
  for (const [f, label] of [[a, "Joy"], [bf, "Bo"], [d, "Dee"], [e, "Ebi"]]) {
    check((await urgentFor(f)).length === 2, `1pm: ${label}'s farmer gets the second urgent message`, await urgentFor(f));
  }
  check((await urgentFor(c)).length === 0, "1pm: birth alarm off, nothing");
  const again = await runCron(BASE, "birth-alarm");
  check(again.body.sent === 0 && (await urgentFor(a)).length === 2, "1pm job run twice: nothing sent twice", again.body);

  // Answered: Joy's "Get ready" done; Not yet for Bo. 6pm: no alarm for them, still for the others.
  await db.query(`UPDATE "Reminder" SET status='DONE', "completedAt"=now() WHERE id=$1`, [joy.job]);
  await db.query(`UPDATE "Reminder" SET "snoozedUntil"=$2 WHERE id=$1`, [bo.job, addDays(T, 1)]);
  await runCron(BASE, "push-evening");
  check((await urgentFor(a)).length === 2, "6pm: Get ready marked done, no more alarm today", await urgentFor(a));
  check((await urgentFor(bf)).length === 2, "6pm: answered Not yet, no more alarm today", await urgentFor(bf));
  check((await urgentFor(d)).length === 3 && (await urgentFor(e)).length === 3, "6pm: not answered, the third urgent message", { d: await urgentFor(d), e: await urgentFor(e) });
  check((await ordinaryFor(a)).includes("Did you check Kiki for heat today?"), "6pm: the ordinary reminder for the other job still comes", await ordinaryFor(a));
  void ebi;
}

await b.close();
await db.end();
done();
