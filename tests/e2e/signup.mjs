// Sign-up: SMS codes and their limits (SMS mode), invite codes and login limits (invite mode),
// and sign-up closed (neither). The runner runs it once per mode, SMS first: the later modes
// replay requests captured in SMS mode, and closed mode logs in the farmer made in invite mode.
import { chromium } from "playwright";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { BASE, MODE, OUT, SERVER_LOG, TERMII, connectDb, newContext, phone, e164, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const SRVLOG = SERVER_LOG;
const S = OUT;
const num = phone;
const run = num("000").slice(-4);
async function page(ip) {
  const ctx = await newContext(b, {}, { ip });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); return p;
}
const users = async (phone) => (await db.query(`SELECT id FROM "User" WHERE phone=$1`, [phone])).rowCount;
const msgs = async () => (await fetch(`${TERMII}/messages`)).json();
const codeIn = (m) => m.sms.match(/\b(\d{6})\b/)[1];
const alertText = async (p) => (await p.getByRole("alert").filter({ hasText: /./ }).first().innerText().catch(() => "(no alert)"));
async function signupForm(p, phone, { pin = "2580", invite } = {}) {
  await p.goto(`${BASE}/signup`); await p.locator("#phone").waitFor();
  await p.fill("#phone", phone); await p.fill("#pin", pin); await p.fill("#pinAgain", pin);
  if (invite !== undefined) await p.fill("#invite", invite);
  await p.getByRole("button", { name: "Create account" }).click();
}
async function settle(p) { await p.waitForLoadState("networkidle"); await p.waitForTimeout(300); }
async function login(p, phone, pin) {
  await p.goto(`${BASE}/login`); await p.fill("#phone", phone); await p.fill("#pin", pin);
  await p.getByRole("button", { name: "Log in" }).click(); await settle(p);
  return p.url().endsWith("/today") ? "in" : await alertText(p);
}
// Server action calls captured in SMS mode, replayed in the other modes.
const CAP = `${S}/signup-actions.json`;
const FARMER = `${S}/signup-farmer.json`;
const captured = existsSync(CAP) ? JSON.parse(readFileSync(CAP, "utf8")) : {};
async function capture(p, name, fn) {
  const req = p.waitForRequest((r) => r.method() === "POST" && r.headers()["next-action"]);
  await fn(); const r = await req;
  captured[name] = { url: r.url(), headers: r.headers(), body: r.postData() };
}
async function replay(p, name, replace = {}) {
  const c = captured[name]; let body = c.body;
  for (const [a, z] of Object.entries(replace)) body = body.split(a).join(z);
  const h = { ...c.headers }; delete h["content-length"];
  const res = await p.request.post(c.url, { headers: h, data: body });
  return res.text();
}

if (MODE === "sms") {
  const p = await page("10.0.0.1");
  const before = (await msgs()).length;

  // ---- Page ----
  await p.goto(`${BASE}/signup`);
  check((await p.locator("#invite").count()) === 0, "SMS mode: no invite box");
  // ---- Step 1: number and PIN, code sent, no account yet ----
  await capture(p, "signup", () => signupForm(p, num("601")));
  await p.locator("#code").waitFor();
  let m = (await msgs()).slice(before);
  check(m.length === 1, "one SMS sent", m.length);
  check(m[0]?.channel === "dnd" && m[0]?.to === e164("601").slice(1) && m[0]?.from === "Bredda", "dnd channel, right number and sender", `${m[0]?.channel} ${m[0]?.to} ${m[0]?.from}`);
  const code1 = codeIn(m[0]);
  check((await users(e164("601"))) === 0, "no account before the code");
  const row = (await db.query(`SELECT "codeHash", "pinHash" FROM "SignupCode" WHERE phone=$1`, [e164("601")])).rows[0];
  check(row && /^[0-9a-f]{64}$/.test(row.codeHash) && !row.codeHash.includes(code1) && row.pinHash.startsWith("$2"), "code stored hashed, PIN stored hashed");
  const log = (await db.query(`SELECT message, purpose FROM "SmsLog" WHERE phone=$1`, [e164("601")])).rows[0];
  check(log?.purpose === "SIGNUP" && log.message.includes("******") && !log.message.includes(code1), "SMS log masks the code", log?.message);
  await p.screenshot({ path: `${S}/su-code.png` });
  const btn = p.getByRole("button", { name: /Send a new code/ });
  check(await btn.isDisabled() && /in \d+s/.test(await btn.innerText()), "Send a new code is greyed with a countdown", await btn.innerText());
  // ---- Wrong code ----
  const wrong = code1 === "000000" ? "111111" : "000000";
  await p.fill("#code", wrong); await p.getByRole("button", { name: "Create account" }).click(); await settle(p);
  check((await alertText(p)).includes("not correct"), "wrong code refused", await alertText(p));
  check((await users(e164("601"))) === 0, "still no account");
  // ---- Resend within 60 s: forced past the disabled button, refused by the server ----
  await capture(p, "signupCode-resend", async () => { await btn.evaluate((e) => (e.disabled = false)); await btn.click(); });
  await settle(p);
  check(/Please wait \d+ seconds/.test(await alertText(p)), "resend within 60 s refused", await alertText(p));
  check((await msgs()).length - before === 1, "no second SMS");
  // ---- Right code: account created ----
  await p.fill("#code", code1); await p.getByRole("button", { name: "Create account" }).click();
  await p.waitForURL("**/today");
  check((await users(e164("601"))) === 1, "right code creates the account, logged in");
  // ---- Same code again ----
  const p2 = await page("10.0.0.2");
  const again = await replay(p2, "signupCode-resend", { [`${run}`]: `${run}` }).catch((e) => String(e));
  check(again.includes("already has an account"), "resend for a number that now has an account is refused");
  // ---- 080 vs +234: one account ----
  await signupForm(p2, `+234 803 601 ${run}`); await settle(p2);
  check((await alertText(p2)).includes("already has an account"), "+234 form of the same number refused", await alertText(p2));
  check((await users(e164("601"))) === 1, "still one account");
  check((await login(p2, `+2348036 01${run}`.replace("6 01", "601"), "2580")) === "in", "logs in with +234 form and the PIN chosen at sign-up");

  // ---- 5 wrong tries ----
  const p3 = await page("10.0.0.3");
  await signupForm(p3, num("602")); await p3.locator("#code").waitFor();
  const code2 = codeIn((await msgs()).at(-1));
  const bad = code2 === "123456" ? "654321" : "123456";
  for (let i = 0; i < 5; i++) { await p3.fill("#code", bad); await p3.getByRole("button", { name: "Create account" }).click(); await settle(p3); }
  check((await alertText(p3)).includes("Too many wrong codes"), "5th wrong code: too many", await alertText(p3));
  await p3.fill("#code", code2); await p3.getByRole("button", { name: "Create account" }).click(); await settle(p3);
  check((await users(e164("602"))) === 0, "right code after 5 wrong tries does not work", await alertText(p3));
  // ---- Resend after 60 s: old code dead, new works ----
  await db.query(`UPDATE "SignupCode" SET "createdAt" = "createdAt" - interval '61 seconds' WHERE phone=$1`, [e164("602")]);
  const r = p3.getByRole("button", { name: /Send a new code/ });
  await r.evaluate((e) => (e.disabled = false)); await r.click(); await settle(p3);
  check((await p3.getByRole("status").innerText().catch(() => "")).includes("new code"), "resend after 60 s sends a new code");
  const code3 = codeIn((await msgs()).at(-1));
  check(code3 !== undefined, "second SMS arrived");
  await p3.fill("#code", code3); await p3.getByRole("button", { name: "Create account" }).click();
  await p3.waitForURL("**/today");
  check((await users(e164("602"))) === 1, "new code creates the account");

  // ---- Expired ----
  const p4 = await page("10.0.0.4");
  await signupForm(p4, num("603")); await p4.locator("#code").waitFor();
  const code4 = codeIn((await msgs()).at(-1));
  await db.query(`UPDATE "SignupCode" SET "expiresAt" = now() - interval '1 second' WHERE phone=$1`, [e164("603")]);
  await p4.fill("#code", code4); await p4.getByRole("button", { name: "Create account" }).click(); await settle(p4);
  check((await users(e164("603"))) === 0 && (await alertText(p4)).includes("expired"), "expired code refused", await alertText(p4));
  // ---- Codes per number: 3 an hour ----
  const p5 = await page("10.0.0.5");
  const ageCodes = (ph) => db.query(`UPDATE "SignupCode" SET "createdAt" = "createdAt" - interval '61 seconds' WHERE phone=$1`, [ph]);
  for (let i = 0; i < 3; i++) { await signupForm(p5, num("604")); await p5.locator("#code").waitFor(); await ageCodes(e164("604")); }
  await signupForm(p5, num("604")); await settle(p5);
  check((await alertText(p5)).includes("wait an hour"), "4th code in an hour refused", await alertText(p5));
  // ---- 5 a day (sign-up and Forgot PIN together) ----
  await db.query(`UPDATE "RateLimit" SET "count" = 0 WHERE key=$1`, [`code:phone:${e164("604")}`]); // as if the next hour
  await db.query(`UPDATE "RateLimit" SET "count" = 5 WHERE key=$1`, [`code-day:phone:${e164("604")}`]);
  const n = (await msgs()).length;
  await signupForm(p5, num("604")); await settle(p5);
  check((await alertText(p5)).includes("today"), "6th code in a day refused", await alertText(p5));
  check((await msgs()).length === n, "no SMS sent");
  // ---- Signup tries per number: 5 an hour (the 6th press) ----
  check((await alertText(p5)) !== "" , "(signup tries so far on 604: 5)");
  await signupForm(p5, num("604")); await settle(p5);
  check((await alertText(p5)).includes("Too many tries"), "6th sign-up try in an hour refused", await alertText(p5));
  // ---- Codes per IP: 20 an hour ----
  await db.query(`INSERT INTO "RateLimit"(key,"windowStart",count) VALUES ($1, date_trunc('hour', now() AT TIME ZONE 'UTC'), 20) ON CONFLICT (key,"windowStart") DO UPDATE SET count=20`, ["code:ip:10.9.9.9"]);
  const ipKeys = (await db.query(`SELECT key, "windowStart"::text FROM "RateLimit" WHERE key LIKE 'code:ip:%' ORDER BY key LIMIT 3`)).rows;
  console.log("  ip keys:", JSON.stringify(ipKeys));
  const pA = await page("10.9.9.9"), pB = await page("10.9.9.8");
  await signupForm(pA, num("605")); await settle(pA);
  check((await alertText(pA)).includes("this network"), "21st code from one IP refused", await alertText(pA));
  await signupForm(pB, num("605")); await pB.locator("#code").waitFor().catch(() => {});
  check((await pB.locator("#code").count()) === 1, "same number from another IP is fine");
  // ---- Whole app: daily limit ----
  // Farmer 601's last code may be under a minute old on a fast run: age it, so the per-number wait
  // does not answer first.
  await db.query(`UPDATE "SignupCode" SET "createdAt" = "createdAt" - interval '61 seconds' WHERE phone=$1`, [e164("601")]);
  await db.query(`UPDATE "PinResetCode" SET "createdAt" = "createdAt" - interval '61 seconds' WHERE "userId" IN (SELECT id FROM "User" WHERE phone=$1)`, [e164("601")]);
  await db.query(`UPDATE "RateLimit" SET count = 100 WHERE key='code-day:all'`);
  const n2 = (await msgs()).length;
  const pC = await page("10.0.0.7");
  await signupForm(pC, num("606")); await settle(pC);
  check((await alertText(pC)).includes("cannot send more codes today"), "app-wide daily limit: sign-up refused", await alertText(pC));
  await pC.goto(`${BASE}/forgot-pin`); await pC.fill("#phone", num("601")); await pC.getByRole("button", { name: "Send code" }).click(); await settle(pC);
  check((await alertText(pC)).includes("cannot send more codes today"), "app-wide daily limit: Forgot PIN refused", await alertText(pC));
  check((await msgs()).length === n2, "no SMS sent");
  await db.query(`UPDATE "RateLimit" SET count = 0 WHERE key='code-day:all'`);
  // ---- Forgot PIN works in SMS mode, dnd, and is captured for the replay ----
  const pD = await page("10.0.0.8");
  await pD.goto(`${BASE}/forgot-pin`); await pD.fill("#phone", num("601"));
  await capture(pD, "forgot", () => pD.getByRole("button", { name: "Send code" }).click());
  await pD.locator("#code").waitFor();
  const fm = (await msgs()).at(-1);
  check(fm.sms.includes("reset your PIN") && fm.channel === "dnd", "Forgot PIN code sent by dnd");
  const fcode = codeIn(fm);
  await pD.fill("#code", fcode); await pD.fill("#pin", "3691"); await pD.fill("#pinAgain", "3691");
  await pD.getByRole("button", { name: "Set new PIN" }).click(); await pD.waitForURL("**/today");
  check(true, "Forgot PIN reset works");
  const day = (await db.query(`SELECT count FROM "RateLimit" WHERE key=$1`, [`code-day:phone:${e164("601")}`])).rows[0]?.count;
  check(day === 2, "sign-up and Forgot PIN codes counted together for the number", day);
  // ---- Logs ----
  const allCodes = (await msgs()).map(codeIn);
  const srv = readFileSync(SRVLOG, "utf8");
  check(!allCodes.some((c) => srv.includes(c)), `no code in the server log (${allCodes.length} codes checked)`);
  writeFileSync(CAP, JSON.stringify(captured));
}

if (MODE === "invite") {
  const p = await page("10.1.0.1");
  await p.goto(`${BASE}/signup`);
  check((await p.locator("#invite").count()) === 1, "invite box shown");
  await p.screenshot({ path: `${S}/su-invite.png` });
  await signupForm(p, num("701"), { invite: "WRONG-CODE" }); await settle(p);
  check((await alertText(p)).includes("invite code is not correct"), "wrong invite code: clear message", await alertText(p));
  check((await users(e164("701"))) === 0, "nothing saved");
  check((await db.query(`SELECT 1 FROM "SignupCode" WHERE phone=$1`, [e164("701")])).rowCount === 0, "no code row either");
  await signupForm(p, num("701"), { invite: " farm 2027 " }); await p.waitForURL("**/today");
  check((await users(e164("701"))) === 1, "right invite code (any case, spaces) creates the account");
  writeFileSync(FARMER, JSON.stringify({ phone: num("701"), pin: "2580" }));
  const p2 = await page("10.1.0.2");
  await signupForm(p2, `+234${num("701").replace(/\s/g, "").slice(1)}`, { invite: "FARM2027" }); await settle(p2);
  check((await alertText(p2)).includes("already has an account"), "+234 form of the same number refused", await alertText(p2));
  for (const bad of ["0603 123 4567", "+44 7700 900123", "0803 123 456", "01 234 5678"]) {
    await signupForm(p2, bad, { invite: "FARM2027" }); await settle(p2);
    check((await alertText(p2)).includes("Nigerian mobile number"), `not accepted: ${bad}`);
  }
  // Forgot PIN: not available, WhatsApp button, and the action refuses too.
  await p2.goto(`${BASE}/forgot-pin`); await settle(p2);
  const text = await p2.getByRole("main").innerText();
  check(text.includes("Resetting your PIN by SMS is not available yet. Message us on WhatsApp."), "Forgot PIN: not available + WhatsApp text");
  const href = await p2.getByRole("link", { name: "Open WhatsApp" }).getAttribute("href");
  check(href?.startsWith("https://wa.me/2348091234567"), "WhatsApp button opens wa.me with the support number", href);
  check((await p2.locator("#phone").count()) === 0, "no phone box, no pretend code");
  await p2.screenshot({ path: `${S}/su-forgot-off.png` });
  const out = await replay(p2, "forgot", { [`0803 601 `]: `0803 601 ` });
  check(out.includes("not available yet"), "Forgot PIN action refuses without Termii");
  const srv = readFileSync(SRVLOG, "utf8");
  check(!srv.includes("SMS not sent") || !/SMS not sent[^\n]*: Bredda/.test(srv), "no SMS text in the server log");
  // Login limits: failed tries only.
  const p3 = await page("10.1.0.3");
  for (let i = 0; i < 3; i++) check((await login(p3, num("701"), "2580")) === "in", `right PIN logs in (${i + 1}), successes not counted`);
  const ghost = num("799");
  for (let i = 0; i < 10; i++) await login(p3, ghost, "1111");
  check((await login(p3, ghost, "1111")).includes("Too many wrong tries"), "11th failed login for one number is blocked", await alertText(p3));
  const succ = (await db.query(`SELECT count FROM "RateLimit" WHERE key=$1`, [`login-fail:phone:${e164("701")}`])).rows[0];
  check(!succ, "no login-fail counter for the farmer who only logged in fine");
  await db.query(`INSERT INTO "RateLimit"(key,"windowStart",count) VALUES ($1, date_trunc('hour', now() AT TIME ZONE 'UTC'), 100) ON CONFLICT (key,"windowStart") DO UPDATE SET count=100`, ["login-fail:ip:10.1.9.9"]);
  const pI = await page("10.1.9.9");
  check((await login(pI, num("701"), "2580")).includes("Too many wrong tries"), "IP with 100 failed logins this hour is blocked");
  check((await login(p3, num("701"), "2580")) === "in", "farmer on another IP still logs in");
}

if (MODE === "closed") {
  const p = await page("10.2.0.1");
  await p.goto(`${BASE}/signup`); await settle(p);
  check((await p.getByRole("main").innerText()).includes("Sign-up is closed"), "production with neither: sign-up closed");
  check((await p.locator("#phone").count()) === 0, "no form");
  await p.screenshot({ path: `${S}/su-closed.png` });
  const countUsers = async () => (await db.query(`SELECT count(*)::int c FROM "User"`)).rows[0].c;
  const before = await countUsers();
  const out = await replay(p, "signup", { [run]: run });
  check(out.includes("Sign-up is closed"), "sign-up action refuses too");
  // Counted before and after, so farmers made by other suites a moment ago do not matter.
  check((await countUsers()) === before, "nothing saved", { before, after: await countUsers() });
  await p.goto(`${BASE}/forgot-pin`); await settle(p);
  const t = await p.getByRole("main").innerText();
  check(t.includes("not available yet") && !t.includes("WhatsApp"), "Forgot PIN: not available, no WhatsApp button without SUPPORT_WHATSAPP", t.replace(/\n+/g, " | "));
  const old = JSON.parse(readFileSync(FARMER, "utf8"));
  check((await login(p, old.phone, old.pin)) === "in", "existing user still logs in");
}

await b.close();
await db.end();
done();
