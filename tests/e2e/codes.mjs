// SMS code spam: how many codes really go out when someone taps fast, uses many numbers, many phones
// or one network, and whether Forgot PIN gives away which numbers have an account. SMS mode, with
// the fake VerifyNow answering after a delay like the real one (no credit is ever spent).
//
// Limits checked (src/lib/verification.ts): per number 3 codes a day (sign-up and Forgot PIN
// together) with waits of 1, 3 and 10 minutes; per phone (browser) and per network (IP) a few a
// day; the whole app CODE_SMS_DAILY_LIMIT a day.
import { chromium } from "playwright";
import { BASE, MODE, OUT, VERIFYNOW, connectDb, newContext, phone, e164, suite } from "./lib.mjs";

const { check, done } = suite();
// PGlite (the default test database) mixes up many connections at once and fails some of them, so
// "no server errors" is only checked on real Postgres: E2E_POSTGRES_PORT=5432 npm run test:e2e -- codes
const REAL_POSTGRES = !/:5544\//.test(process.env.E2E_DATABASE_URL ?? "");
const noServerErrors = (statuses, label = "no server errors") =>
  REAL_POSTGRES ? check(statuses.every((st) => st < 500), label, statuses.join(",")) : info(`${label} (not checked on PGlite)`, statuses.join(","));
if (MODE !== "sms") throw new Error("codes runs in SMS mode only");
const db = await connectDb();
const b = await chromium.launch();
const num = phone;

const vn = async (path, method = "GET") => (await fetch(`${VERIFYNOW}${path}`, { method })).json();
const sentTo = async (e) => (await vn("/_sent")).filter((m) => m.phone === e).length;
const sentAll = async () => (await vn("/_sent")).length;
const info = (label, value) => console.log(`INFO ${label}: ${typeof value === "string" ? value : JSON.stringify(value)}`);
// The real VerifyNow answers in a few hundred ms over the internet; without a delay, fast taps
// would never overlap and the tests would prove nothing.
await vn("/_mode?delay=700&send=ok&check=ok", "POST");

async function page(ip, { clock = false } = {}) {
  const ctx = await newContext(b, {}, { ip });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  if (clock) await p.clock.install();
  return p;
}
async function settle(p) { await p.waitForLoadState("networkidle"); await p.waitForTimeout(300); }
const alertText = async (p) => (await p.getByRole("alert").filter({ hasText: /./ }).first().innerText().catch(() => "(no alert)"));
const ageCodes = (e, seconds) =>
  db.query(`UPDATE "PhoneVerification" SET "createdAt" = "createdAt" - make_interval(secs => $2), "expiresAt" = "expiresAt" - make_interval(secs => $2) WHERE phone=$1`, [e, seconds]);

async function signupForm(p, number, pin = "2580") {
  await p.goto(`${BASE}/signup`); await p.locator("#phone").waitFor();
  await p.fill("#phone", number); await p.fill("#pin", pin); await p.fill("#pinAgain", pin);
  await p.getByRole("button", { name: "Create account" }).click();
}
async function forgotForm(p, number, pin = "3691") {
  await p.goto(`${BASE}/forgot-pin`); await p.locator("#phone").waitFor();
  await p.fill("#phone", number); await p.fill("#pin", pin); await p.fill("#pinAgain", pin);
  await p.getByRole("button", { name: "Send code" }).click();
}

// ---- Captured requests, replayed many times at once ----
// Each replay goes out like a separate tap: from `ctx` (its own cookies = its own phone) and `ip`.
const captured = {};
async function capture(name, fn, p) {
  const req = p.waitForRequest((r) => r.method() === "POST" && r.headers()["next-action"]);
  await fn();
  const r = await req;
  captured[name] = { url: r.url(), headers: r.headers(), body: r.postData() };
}
async function replay(ctx, name, ip, replace = {}) {
  const c = captured[name];
  let body = c.body;
  for (const [a, z] of Object.entries(replace)) body = body.split(a).join(z);
  const h = { ...c.headers, "x-forwarded-for": ip };
  delete h["content-length"]; delete h.cookie;
  const res = await ctx.request.post(c.url, { headers: h, data: body, failOnStatusCode: false });
  return { status: res.status(), text: await res.text() };
}
const freshCtx = async (ip) => (await newContext(b, {}, { ip }));
/** Other suites and earlier parts send codes too: each part starts with the app's daily count at 0. */
const resetAppCount = () => db.query(`UPDATE "RateLimit" SET count = 0 WHERE key='code-day:all'`);

// A farmer with an account, for Forgot PIN.
await resetAppCount();
const OWNER = { n: num("790"), e: e164("790") };
{
  const p = await page("10.70.0.1");
  await signupForm(p, OWNER.n);
  await p.locator("#code").waitFor();
  await p.fill("#code", (await vn("/_sent")).filter((m) => m.phone === OWNER.e).at(-1).code);
  await p.waitForURL("**/today");
  await p.context().close();
  // As if they signed up on another day: Forgot PIN starts with no codes counted for either number.
  await db.query(`DELETE FROM "PhoneVerification" WHERE phone=$1`, [OWNER.e]);
}

// Capture one sign-up press and one Forgot PIN press to replay.
const CAP_SIGNUP = num("791"), CAP_FORGOT = num("792");
{
  const p = await page("10.70.0.2");
  await p.goto(`${BASE}/signup`); await p.locator("#phone").waitFor();
  await p.fill("#phone", CAP_SIGNUP); await p.fill("#pin", "2580"); await p.fill("#pinAgain", "2580");
  await capture("signup", () => p.getByRole("button", { name: "Create account" }).click(), p);
  await settle(p);
  await p.goto(`${BASE}/forgot-pin`); await p.locator("#phone").waitFor();
  await p.fill("#phone", CAP_FORGOT); await p.fill("#pin", "3691"); await p.fill("#pinAgain", "3691");
  await capture("forgot", () => p.getByRole("button", { name: "Send code" }).click(), p);
  await settle(p);
  await p.context().close();
}

// ---- 1. 20 taps at the same moment for one number, from one phone ----
await resetAppCount();
{
  const n = num("701"), e = e164("701");
  const ctx = await freshCtx("10.71.0.1");
  // The phone already has its cookie from an earlier visit.
  const warm = await ctx.newPage(); await warm.goto(`${BASE}/signup`);
  const res = await Promise.all(Array.from({ length: 20 }, () => replay(ctx, "signup", "10.71.0.1", { [CAP_SIGNUP]: n })));
  info("20 taps at once, one number, one phone: SMS sent", await sentTo(e));
  check((await sentTo(e)) === 1, "20 taps at once on one number from one phone: one SMS", await sentTo(e));
  noServerErrors(res.map((r) => r.status));
  await ctx.close();
}

// ---- 2. 20 phones at the same moment for one number ----
await resetAppCount();
{
  const n = num("702"), e = e164("702");
  const ctxs = await Promise.all(Array.from({ length: 20 }, (_, i) => freshCtx(`10.72.0.${i + 1}`)));
  const res = await Promise.all(ctxs.map((c, i) => replay(c, "signup", `10.72.0.${i + 1}`, { [CAP_SIGNUP]: n })));
  info("20 phones at once, one number: SMS sent", await sentTo(e));
  check((await sentTo(e)) === 1, "20 phones (20 networks) at once on one number: one SMS", await sentTo(e));
  noServerErrors(res.map((r) => r.status));
  await Promise.all(ctxs.map((c) => c.close()));
}

// ---- 3. One network (shared IP), 25 different numbers at the same moment ----
await resetAppCount();
{
  const ip = "10.73.0.1";
  const before = await sentAll();
  const t0 = Date.now();
  const ctxs = await Promise.all(Array.from({ length: 25 }, () => freshCtx(ip)));
  const res = await Promise.all(ctxs.map((c, i) => replay(c, "signup", ip, { [CAP_SIGNUP]: num(String(730 + i).padStart(3, "0")) })));
  const went = (await sentAll()) - before;
  info("one IP, 25 numbers at once: SMS sent", went);
  info("one IP, 25 numbers at once: answer statuses", res.map((r) => r.status).join(","));
  info("one IP, 25 numbers at once: seconds until all answered", ((Date.now() - t0) / 1000).toFixed(1));
  check(went <= 10, "one network, 25 numbers at once: at most 10 SMS (the network's daily share)", went);
  noServerErrors(res.map((r) => r.status));
  // The same IP keeps being refused afterwards, one at a time too.
  const later = await replay(await freshCtx(ip), "signup", ip, { [CAP_SIGNUP]: num("756") });
  check((await sentAll()) - before === went, "the next number from that network is refused too", later.text.match(/"error":"[^"]*"/)?.[0]);
  await Promise.all(ctxs.map((c) => c.close()));
}

// ---- 4. One phone (browser), changing numbers one after another, each from a new network ----
await resetAppCount();
{
  const ctx = await freshCtx("10.74.0.1");
  const before = await sentAll();
  for (let i = 0; i < 8; i++) await replay(ctx, "signup", `10.74.0.${i + 1}`, { [CAP_SIGNUP]: num(String(760 + i)) });
  const went = (await sentAll()) - before;
  info("one phone, 8 numbers in a row: SMS sent", went);
  check(went <= 4, "one phone, 8 numbers in a row (even on different networks): at most 4 SMS", went);
  await ctx.close();
}

// ---- 5. Waits of 1, then 3, then 10 minutes, and 3 codes a day per number ----
await resetAppCount();
{
  const n = num("703"), e = e164("703");
  const p = await page("10.75.0.1", { clock: true });
  await signupForm(p, n);
  await p.locator("#code").waitFor();
  check((await sentTo(e)) === 1, "first code sent");
  // The code runs out after 60 s on the phone; on the server, 61 s pass.
  await ageCodes(e, 61); await p.clock.fastForward(61_000);
  const resend = p.getByRole("button", { name: /Send a new code/ });
  await resend.waitFor();
  check(await resend.isEnabled(), "after 1 minute: Send a new code can be pressed", await resend.innerText());
  await resend.click(); await settle(p);
  check((await sentTo(e)) === 2, "second code sent after 1 minute", await sentTo(e));

  // Second code: the next one only 3 minutes later. The code runs out after 60 s: the button counts down.
  await ageCodes(e, 61); await p.clock.fastForward(61_000);
  await resend.waitFor();
  const label2 = await resend.innerText();
  check(/Send a new code in [12]:\d\d/.test(label2) && !(await resend.isEnabled()), "after the 2nd code: button counts down about 2 minutes and cannot be pressed", label2);
  await p.clock.fastForward(30_000);
  await screenshot(p, "codes-resend-countdown");
  const label3 = await resend.innerText();
  check(/Send a new code in 1:[2-3]\d/.test(label3), "the countdown on the button goes down", label3);

  // Refreshing, going back, or another phone cannot skip the wait.
  await signupForm(p, n); await settle(p);
  check((await sentTo(e)) === 2, "refresh and press Create account again: no code sent", await alertText(p));
  const other = await page("10.75.0.2");
  await signupForm(other, n); await settle(other);
  const otherText = await alertText(other);
  check((await sentTo(e)) === 2 && /Please wait [12]:\d\d/.test(otherText), "another phone: refused, says how long to wait", otherText);
  const otherBtn = await other.getByRole("button", { name: /Create account/ }).innerText();
  await screenshot(other, "codes-other-phone-wait");
  check(/[12]:\d\d/.test(otherBtn) && !(await other.getByRole("button", { name: /Create account/ }).isEnabled()), "another phone: the button counts down", otherBtn);
  await forgotForm(other, n); await settle(other);
  check((await sentTo(e)) === 2, "Forgot PIN for the same number cannot skip the wait either", await alertText(other));

  // 3 minutes after the 2nd code: the 3rd.
  await ageCodes(e, 180);
  const p2 = await page("10.75.0.1", { clock: true });
  await signupForm(p2, n); await p2.locator("#code").waitFor().catch(() => {});
  check((await sentTo(e)) === 3, "third code sent after 3 minutes", await sentTo(e));
  // That was the last one today: no Send a new code, the WhatsApp help instead.
  const help = p2.getByText("No code yet? Message us on WhatsApp");
  check((await help.count()) === 1 && (await p2.getByRole("link", { name: /WhatsApp/ }).count()) >= 1, "after the 3rd code: No code yet? Message us on WhatsApp, with the button");
  await ageCodes(e, 601); await p2.clock.fastForward(61_000); await settle(p2);
  check((await p2.getByRole("button", { name: /Send a new code/ }).count()) === 0, "no Send a new code after the 3rd code, even 10 minutes later");
  await signupForm(p2, n); await settle(p2);
  check((await sentTo(e)) === 3 && (await alertText(p2)).includes("No code yet? Message us on WhatsApp"), "a 4th code the same day: refused with the WhatsApp message", await alertText(p2));
  await forgotForm(other, n); await settle(other);
  check((await sentTo(e)) === 3, "Forgot PIN counts with sign-up: still 3", await sentTo(e));
  await screenshot(p2, "codes-limit-reached");
}

// ---- 6. Forgot PIN for a number with no account: no SMS, and the same answers ----
await resetAppCount();
{
  const ghost = { n: num("704"), e: e164("704") };
  const answer = async (who) => {
    const p = await page(who === OWNER ? "10.76.0.1" : "10.76.0.2");
    const t0 = Date.now();
    await forgotForm(p, who.n); await settle(p);
    const ms = Date.now() - t0;
    const text = (await p.locator("main").innerText()).replace(who.n, "<number>").replace(/\d:\d\d/g, "m:ss");
    return { p, text, ms };
  };
  const real = await answer(OWNER), fake = await answer(ghost);
  check((await sentTo(ghost.e)) === 0, "no account: no SMS");
  check((await sentTo(OWNER.e)) >= 2, "with an account: SMS sent");
  check(real.text === fake.text, "first press: the same screen either way", { real: real.text.slice(0, 160), fake: fake.text.slice(0, 160) });
  info("Forgot PIN first press, ms (account / no account)", `${real.ms} / ${fake.ms}`);
  // A wrong code: the same answer.
  for (const x of [real, fake]) { await x.p.fill("#code", "000000"); await settle(x.p); }
  const wrongReal = await alertText(real.p), wrongFake = await alertText(fake.p);
  check(wrongReal === wrongFake, "a wrong code: the same answer either way", { wrongReal, wrongFake });
  // Pressing again at once: the same wait either way.
  const again = async (who) => { const p = await page(who === OWNER ? "10.76.0.3" : "10.76.0.4"); await forgotForm(p, who.n); await settle(p); return (await alertText(p)).replace(/\d:\d\d/, "m:ss"); };
  const a1 = await again(OWNER), a2 = await again(ghost);
  check(a1 === a2 && /Please wait/.test(a1), "pressing again from another phone: the same wait either way", { a1, a2 });
  // Up to the daily limit: the same WhatsApp message either way.
  for (const who of [OWNER, ghost]) {
    const pa = await page("10.76.0.5"), pb = await page("10.76.0.6");
    await ageCodes(who.e, 61); await forgotForm(pa, who.n); await settle(pa);
    await ageCodes(who.e, 181); await forgotForm(pb, who.n); await settle(pb);
  }
  const l1 = await again(OWNER), l2 = await again(ghost);
  check(l1 === l2 && l1.includes("No code yet? Message us on WhatsApp"), "after 3 codes: the same WhatsApp message either way", { l1, l2 });
  check((await sentTo(ghost.e)) === 0, "still no SMS to the number without an account");

  // 20 Forgot PIN presses at once for a number without an account.
  const g2 = num("705");
  const ctxs = await Promise.all(Array.from({ length: 20 }, (_, i) => freshCtx(`10.77.0.${i + 1}`)));
  const res = await Promise.all(ctxs.map((c, i) => replay(c, "forgot", `10.77.0.${i + 1}`, { [CAP_FORGOT]: g2 })));
  check((await sentTo(e164("705"))) === 0, "20 Forgot PIN presses at once, no account: no SMS");
  noServerErrors(res.map((r) => r.status), "20 Forgot PIN presses at once: no server errors");
  const rows = (await db.query(`SELECT count(*)::int AS n FROM "PhoneVerification" WHERE phone=$1`, [e164("705")])).rows[0].n;
  check(rows === 1, "and counted once, like a real code", rows);
  await Promise.all(ctxs.map((c) => c.close()));
}

// ---- 7. The whole app's daily limit still holds ----
{
  // The day's window starts at midnight in Lagos, stored in UTC.
  const dayStartUtc = new Date(Math.floor((Date.now() + 3600e3) / 864e5) * 864e5 - 3600e3).toISOString().replace("Z", "");
  await db.query(`INSERT INTO "RateLimit"(key,"windowStart",count) VALUES ('code-day:all', $1::timestamp, 1000)
    ON CONFLICT (key,"windowStart") DO UPDATE SET count = 1000`, [dayStartUtc]);
  const before = await sentAll();
  const p = await page("10.78.0.1");
  await signupForm(p, num("706")); await settle(p);
  check((await sentAll()) === before && (await alertText(p)).includes("cannot send more codes today"), "the app's daily limit: refused, nothing sent", await alertText(p));
  await db.query(`UPDATE "RateLimit" SET count = 0 WHERE key='code-day:all'`);
}

// ---- 8. Who was stopped by the network or app limit is logged, with no number or IP ----
{
  const { readFileSync } = await import("node:fs");
  const log = process.env.E2E_SERVER_LOG ? readFileSync(process.env.E2E_SERVER_LOG, "utf8") : "";
  const lines = log.split("\n").filter((l) => l.includes("[code-limit]"));
  check(lines.some((l) => /\[code-limit\] network\s*$/.test(l)), "network limit logged as \"[code-limit] network\"", lines.length);
  check(lines.some((l) => /\[code-limit\] app\s*$/.test(l)), "app limit logged as \"[code-limit] app\"", lines.length);
  check(lines.every((l) => /^\s*\[code-limit\] (network|app)\s*$/.test(l)), "those log lines hold no phone number or IP", lines.find((l) => !/^\s*\[code-limit\] (network|app)\s*$/.test(l)));
}

async function screenshot(p, name) { await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true }); }

await vn("/_mode?delay=0", "POST");
await b.close();
await db.end();
done();
