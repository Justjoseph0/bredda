// Sign-up: SMS codes from VerifyNow and their limits (SMS mode, a fake VerifyNow), Termii alone
// not turning codes on (termii mode), invite codes and login limits (invite mode), and sign-up
// closed (neither). The runner runs it once per mode, SMS first: the later modes replay requests
// captured in SMS mode, and closed mode logs in the farmer made in invite mode.
import { chromium } from "playwright";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { BASE, MODE, OUT, SERVER_LOG, TERMII, VERIFYNOW, connectDb, newContext, phone, e164, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const SRVLOG = SERVER_LOG;
const S = OUT;
const num = phone;
const run = num("000").slice(-4);
async function page(ip, { clock = false } = {}) {
  const ctx = await newContext(b, {}, { ip });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000);
  if (clock) await p.clock.install();
  return p;
}
const users = async (phone) => (await db.query(`SELECT id FROM "User" WHERE phone=$1`, [phone])).rowCount;
const termiiMsgs = async () => (await fetch(`${TERMII}/messages`)).json();
const vn = async (path, method = "GET") => (await fetch(`${VERIFYNOW}${path}`, { method })).json();
const sent = () => vn("/_sent");
const checks = () => vn("/_checks");
const codeFor = async (e) => (await sent()).filter((m) => m.phone === e).at(-1);
const vnMode = (q) => vn(`/_mode?${q}`, "POST");
const codeRow = async (e, purpose = "SIGNUP") =>
  (await db.query(`SELECT * FROM "PhoneVerification" WHERE phone=$1 AND purpose=$2 ORDER BY "createdAt" DESC LIMIT 1`, [e, purpose])).rows[0];
const ageCodes = (e) => db.query(`UPDATE "PhoneVerification" SET "createdAt" = "createdAt" - interval '61 seconds' WHERE phone=$1`, [e]);
const dayCount = async (e) => (await db.query(`SELECT count FROM "RateLimit" WHERE key=$1`, [`code-day:phone:${e}`])).rows[0]?.count ?? 0;
/** Types the code; the 6th number sends it by itself. */
async function typeCode(p, code) {
  await p.locator('button[value="verify"]:not([disabled])').waitFor();
  await p.fill("#code", "");
  // Typed number by number, like a farmer; the 6th number sends the code by itself.
  const answered = p.waitForResponse((r) => r.request().method() === "POST" && Boolean(r.request().headers()["next-action"]), { timeout: 10000 });
  await p.locator("#code").pressSequentially(code, { delay: 30 });
  await answered;
  await settle(p);
}
/** Presses a button that is not on the screen (yet), as a tampered page could. */
async function pressHidden(p, intent) {
  await p.evaluate((intent) => {
    const f = document.querySelector("form"); const btn = document.createElement("button");
    btn.type = "submit"; btn.name = "intent"; btn.value = intent; btn.formNoValidate = true; f.append(btn); f.requestSubmit(btn);
  }, intent);
}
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
  const h = { ...c.headers }; delete h["content-length"]; delete h.cookie;
  const res = await p.request.post(c.url, { headers: h, data: body });
  return res.text();
}

if (MODE === "sms") {
  const p = await page("10.0.0.1");
  const before = (await sent()).length;
  const termiiBefore = (await termiiMsgs()).length;

  // ---- Page: VerifyNow wins over the invite code ----
  await p.goto(`${BASE}/signup`);
  check((await p.locator("#invite").count()) === 0, "VerifyNow set: no invite box, even with INVITE_CODE set");
  // ---- Step 1: number and PIN, code sent by VerifyNow, no account yet ----
  await capture(p, "signup", () => signupForm(p, num("601")));
  await p.locator("#code").waitFor();
  let m = (await sent()).slice(before);
  check(m.length === 1, "one code asked from VerifyNow", m.length);
  check(m[0]?.flowType === "SMS" && m[0]?.countryCode === "234" && m[0]?.mobileNumber === e164("601").slice(4) && m[0]?.otpLength === "6",
    "SMS only, Nigeria, right number, 6 numbers", m[0]);
  check((await termiiMsgs()).length === termiiBefore, "nothing sent through Termii");
  const code1 = m[0].code;
  check((await users(e164("601"))) === 0, "no account before the code");
  const row = await codeRow(e164("601"));
  check(row && row.verificationId === m[0].verificationId && /^[0-9a-f]{64}$/.test(row.requesterHash) && row.pinHash.startsWith("$2"),
    "VerifyNow id, requester hash and hashed PIN saved", row);
  check(!JSON.stringify(row).includes(code1), "the code is not stored");
  const log = (await db.query(`SELECT * FROM "SmsLog" WHERE phone=$1`, [e164("601")])).rows[0];
  check(log?.purpose === "SIGNUP" && log.provider === "verifynow" && log.providerMessageId === row.verificationId && !JSON.stringify(log).includes(code1),
    "SMS log: one VerifyNow code, without the code", log?.message);
  // ---- The code screen ----
  const timer = await p.getByRole("timer").innerText();
  check(/works for\s+(1:00|0:[0-5]\d)/.test(timer), "countdown shown", timer);
  const box = p.locator("#code");
  check((await box.getAttribute("inputmode")) === "numeric" && (await box.getAttribute("autocomplete")) === "one-time-code", "number keyboard, phone can fill the code");
  const fontPx = parseFloat(await box.evaluate((e) => getComputedStyle(e).fontSize));
  check(fontPx >= 28, "big numbers in the code box", `${fontPx}px`);
  check(await box.evaluate((e) => e === document.activeElement), "code box ready to type");
  check((await p.getByRole("button", { name: /Send a new code/ }).count()) === 0, "no Send a new code while the code still works");
  await p.screenshot({ path: `${S}/su-code.png` });
  // ---- Wrong code (sent by itself at the 6th number) ----
  const wrong = code1 === "000000" ? "111111" : "000000";
  await capture(p, "signupCode-verify", () => p.fill("#code", wrong)); await settle(p);
  check((await alertText(p)).includes("not correct"), "wrong code refused", await alertText(p));
  check((await users(e164("601"))) === 0, "still no account");
  check(/works for/.test(await p.getByRole("timer").innerText().catch(() => "")), "countdown still running after a wrong code");
  await p.screenshot({ path: `${S}/su-code-wrong.png` });
  // ---- Resend within 60 s: refused by the server ----
  await capture(p, "signupCode-resend", () => pressHidden(p, "resend")); await settle(p);
  check(/Please wait \d+ seconds/.test(await alertText(p)), "resend within 60 s refused", await alertText(p));
  check((await sent()).length - before === 1, "no second code");
  check((await p.locator("#code").count()) === 1, "the code still works after a refused resend");
  // ---- Another phone cannot use this code ----
  const pOther = await page("10.0.0.21");
  const nChecks = (await checks()).length;
  const stolen = await replay(pOther, "signupCode-verify", { [wrong]: code1 });
  check((await users(e164("601"))) === 0 && (await checks()).length === nChecks, "the right code from another phone does not work", stolen.slice(0, 200));
  // ---- Right code: account created ----
  await p.fill("#code", code1);
  await p.waitForURL("**/today");
  check((await users(e164("601"))) === 1, "right code creates the account, logged in");
  check((await checks()).at(-1)?.code === code1, "VerifyNow checked the code");
  // ---- Same code again ----
  const p2 = await page("10.0.0.2");
  const again = await replay(p2, "signupCode-resend", { [`${run}`]: `${run}` }).catch((e) => String(e));
  check(again.includes("start again"), "resend from a phone that never asked is refused", again.slice(0, 160));
  // ---- 080 vs +234: one account ----
  await signupForm(p2, `+234 803 601 ${run}`); await settle(p2);
  check((await alertText(p2)).includes("already has an account"), "+234 form of the same number refused", await alertText(p2));
  check((await users(e164("601"))) === 1, "still one account");
  check((await login(p2, `+2348036 01${run}`.replace("6 01", "601"), "2580")) === "in", "logs in with +234 form and the PIN chosen at sign-up");

  // ---- Through the screen: typing the right code logs in ----
  const pT = await page("10.0.0.22");
  await signupForm(pT, num("611")); await pT.locator("#code").waitFor();
  await pT.fill("#code", (await codeFor(e164("611"))).code);
  await pT.waitForURL("**/today");
  check((await users(e164("611"))) === 1, "6 numbers typed: account created without pressing the button");

  // ---- 5 wrong tries ----
  const p3 = await page("10.0.0.3");
  await signupForm(p3, num("602")); await p3.locator("#code").waitFor();
  const code2 = (await codeFor(e164("602"))).code;
  const bad = code2 === "123456" ? "654321" : "123456";
  for (let i = 0; i < 5; i++) {
    if (!(await p3.locator("#code").count())) break;
    await typeCode(p3, bad);
  }
  const id602 = (await codeFor(e164("602"))).verificationId;
  const tries602 = (await checks()).filter((c) => c.verificationId === id602);
  check((await alertText(p3)).includes("Too many wrong codes"), "5th wrong code: too many", { alert: await alertText(p3), tries: tries602.length, row: (await codeRow(e164("602"))).attempts });
  check((await p3.locator("#code").count()) === 0 && (await p3.getByRole("button", { name: "Send a new code" }).count()) === 1, "code box gone, Send a new code shown");
  const nC = (await checks()).length;
  await p3.evaluate((c) => { const f = document.querySelector("form"); const i = document.createElement("input"); i.name = "code"; i.value = c; f.append(i); }, code2);
  await pressHidden(p3, "verify"); await settle(p3);
  check((await users(e164("602"))) === 0 && (await checks()).length === nC, "right code after 5 wrong tries does not work (not even sent to VerifyNow)", await alertText(p3));
  // ---- Resend after 60 s: old code dead, new works ----
  await ageCodes(e164("602"));
  await p3.getByRole("button", { name: "Send a new code" }).click(); await settle(p3);
  check((await p3.getByRole("status").innerText().catch(() => "")).includes("new code"), "resend after 60 s sends a new code");
  const code3 = await codeFor(e164("602"));
  check(code3?.code !== code2, "a new code from VerifyNow");
  check(/works for\s+(1:00|0:[0-5]\d)/.test(await p3.getByRole("timer").innerText()), "countdown starts again");
  await p3.fill("#code", code3.code);
  await p3.waitForURL("**/today");
  check((await users(e164("602"))) === 1, "new code creates the account");

  // ---- Countdown runs out on the phone ----
  const pClock = await page("10.0.0.23", { clock: true });
  await signupForm(pClock, num("612")); await pClock.locator("#code").waitFor();
  const n612 = (await sent()).length;
  await pClock.clock.fastForward(30_000);
  check(/0:(29|30|31)/.test(await pClock.getByRole("timer").innerText()), "after 30 s the countdown shows about 0:30", await pClock.getByRole("timer").innerText());
  await pClock.clock.fastForward(31_000);
  await pClock.getByRole("button", { name: "Send a new code" }).waitFor();
  check((await alertText(pClock)).includes("This code has expired. Ask for a new one."), "at 0:00: This code has expired. Ask for a new one.", await alertText(pClock));
  check((await pClock.locator("#code").count()) === 0 && (await sent()).length === n612, "code box gone, nothing sent by itself");
  await pClock.screenshot({ path: `${S}/su-code-expired.png` });

  // ---- Expired in Bredda (60 s passed on the server) ----
  const p4 = await page("10.0.0.4");
  await signupForm(p4, num("603")); await p4.locator("#code").waitFor();
  const c4 = await codeFor(e164("603"));
  await db.query(`UPDATE "PhoneVerification" SET "expiresAt" = now() - interval '1 second' WHERE phone=$1`, [e164("603")]);
  await typeCode(p4, c4.code);
  check((await users(e164("603"))) === 0 && (await alertText(p4)).includes("This code has expired. Ask for a new one."), "expired code refused", await alertText(p4));
  check((await p4.getByRole("button", { name: "Send a new code" }).count()) === 1, "Send a new code offered");
  // ---- Expired at VerifyNow (705) ----
  const p4b = await page("10.0.0.24");
  await signupForm(p4b, num("613")); await p4b.locator("#code").waitFor();
  const c4b = await codeFor(e164("613"));
  await vn(`/_expire?id=${c4b.verificationId}`, "POST");
  await typeCode(p4b, c4b.code);
  check((await checks()).at(-1)?.responseCode === 705, "VerifyNow answered 705");
  check((await users(e164("613"))) === 0 && (await alertText(p4b)).includes("This code has expired. Ask for a new one."), "VerifyNow 705: This code has expired. Ask for a new one.", await alertText(p4b));
  check((await p4b.getByRole("button", { name: "Send a new code" }).count()) === 1, "705: Send a new code offered");

  // ---- VerifyNow down: clear words, WhatsApp, no account, nothing counted ----
  await vnMode("send=down");
  const p6 = await page("10.0.0.6");
  await signupForm(p6, num("614")); await settle(p6);
  check((await alertText(p6)).includes("cannot send or check SMS codes right now"), "VerifyNow down: said in simple words", await alertText(p6));
  const wa = await p6.getByRole("link", { name: "Open WhatsApp" }).getAttribute("href").catch(() => null);
  check(wa?.startsWith("https://wa.me/2348091234567"), "VerifyNow down: Open WhatsApp button", wa);
  check((await users(e164("614"))) === 0 && !(await codeRow(e164("614"))) && (await dayCount(e164("614"))) === 0, "VerifyNow down: no account, no code row, not counted");
  await p6.screenshot({ path: `${S}/su-verifynow-down.png` });
  await vnMode("send=nocredit");
  await signupForm(p6, num("614")); await settle(p6);
  check((await alertText(p6)).includes("cannot send or check SMS codes right now") && (await p6.getByRole("link", { name: "Open WhatsApp" }).count()) === 1, "VerifyNow out of credit: same words and WhatsApp", await alertText(p6));
  const failLog = (await db.query(`SELECT status, provider, error FROM "SmsLog" WHERE phone=$1 ORDER BY "createdAt" DESC LIMIT 1`, [e164("614")])).rows[0];
  check(failLog?.status === "FAILED" && failLog.provider === "verifynow", "failed send logged as FAILED", failLog);
  // Down while checking: the try is given back and the code still works afterwards.
  await vnMode("send=ok&check=down");
  await signupForm(p6, num("614")); await p6.locator("#code").waitFor();
  const c6 = await codeFor(e164("614"));
  await typeCode(p6, c6.code);
  check((await alertText(p6)).includes("cannot send or check SMS codes right now") && (await p6.getByRole("link", { name: "Open WhatsApp" }).count()) === 1, "check down: simple words and WhatsApp", await alertText(p6));
  check((await users(e164("614"))) === 0 && (await codeRow(e164("614"))).attempts === 0, "check down: no account, try not counted");
  await vnMode("check=ok");
  await typeCode(p6, c6.code);
  await p6.waitForURL("**/today");
  check((await users(e164("614"))) === 1, "VerifyNow back: the same code works");
  // A token that runs out is renewed.
  await vn("/_revoke", "POST");
  const p7 = await page("10.0.0.25");
  await signupForm(p7, num("615")); await p7.locator("#code").waitFor().catch(() => {});
  check((await p7.locator("#code").count()) === 1, "token refused: a new one is fetched and the code is sent");

  // ---- Codes per number: 3 an hour ----
  const p5 = await page("10.0.0.5");
  for (let i = 0; i < 3; i++) { await signupForm(p5, num("604")); await p5.locator("#code").waitFor(); await ageCodes(e164("604")); }
  await signupForm(p5, num("604")); await settle(p5);
  check((await alertText(p5)).includes("wait an hour"), "4th code in an hour refused", await alertText(p5));
  // ---- 5 a day (sign-up and Forgot PIN together) ----
  await db.query(`UPDATE "RateLimit" SET "count" = 0 WHERE key=$1`, [`code:phone:${e164("604")}`]); // as if the next hour
  await db.query(`UPDATE "RateLimit" SET "count" = 5 WHERE key=$1`, [`code-day:phone:${e164("604")}`]);
  const n = (await sent()).length;
  await signupForm(p5, num("604")); await settle(p5);
  check((await alertText(p5)).includes("today"), "6th code in a day refused", await alertText(p5));
  check((await sent()).length === n, "no code sent");
  // ---- Signup tries per number: 5 an hour (the 6th press) ----
  await signupForm(p5, num("604")); await settle(p5);
  check((await alertText(p5)).includes("Too many tries"), "6th sign-up try in an hour refused", await alertText(p5));
  // ---- Codes per IP: 20 an hour ----
  await db.query(`INSERT INTO "RateLimit"(key,"windowStart",count) VALUES ($1, date_trunc('hour', now() AT TIME ZONE 'UTC'), 20) ON CONFLICT (key,"windowStart") DO UPDATE SET count=20`, ["code:ip:10.9.9.9"]);
  const pA = await page("10.9.9.9"), pB = await page("10.9.9.8");
  await signupForm(pA, num("605")); await settle(pA);
  check((await alertText(pA)).includes("this network"), "21st code from one IP refused", await alertText(pA));
  await signupForm(pB, num("605")); await pB.locator("#code").waitFor().catch(() => {});
  check((await pB.locator("#code").count()) === 1, "same number from another IP is fine");
  // ---- Whole app: 30 codes a day by default ----
  await ageCodes(e164("601"));
  await db.query(`UPDATE "RateLimit" SET count = 30 WHERE key='code-day:all'`);
  const n2 = (await sent()).length;
  const pC = await page("10.0.0.7");
  await signupForm(pC, num("606")); await settle(pC);
  check((await alertText(pC)).includes("cannot send more codes today"), "app-wide limit of 30 a day: sign-up refused", await alertText(pC));
  await pC.goto(`${BASE}/forgot-pin`); await pC.fill("#phone", num("601")); await pC.fill("#pin", "3691"); await pC.fill("#pinAgain", "3691");
  await pC.getByRole("button", { name: "Send code" }).click(); await settle(pC);
  check((await alertText(pC)).includes("cannot send more codes today"), "app-wide daily limit: Forgot PIN refused", await alertText(pC));
  check((await sent()).length === n2, "no code sent");
  await db.query(`UPDATE "RateLimit" SET count = 29 WHERE key='code-day:all'`);
  await signupForm(pC, num("606")); await pC.locator("#code").waitFor().catch(() => {});
  check((await pC.locator("#code").count()) === 1, "the 30th code of the day is sent");
  await db.query(`UPDATE "RateLimit" SET count = 0 WHERE key='code-day:all'`);

  // ---- Forgot PIN: number and new PIN, then the code ----
  const dayBefore = await dayCount(e164("601"));
  const pD = await page("10.0.0.8");
  // The same phone that signed 601 up: its sign-up code must not work for Forgot PIN, nor the other way.
  await pD.context().addCookies((await p.context().cookies()).filter((c) => c.name === "bredda-code"));
  await pD.goto(`${BASE}/forgot-pin`); await pD.locator("#phone").waitFor();
  await pD.screenshot({ path: `${S}/su-forgot.png` });
  await pD.fill("#phone", num("601")); await pD.fill("#pin", "3691"); await pD.fill("#pinAgain", "3691");
  await capture(pD, "forgot", () => pD.getByRole("button", { name: "Send code" }).click());
  await pD.locator("#code").waitFor();
  const fm = await codeFor(e164("601"));
  check(fm.flowType === "SMS" && (await codeRow(e164("601"), "PIN_RESET"))?.verificationId === fm.verificationId, "Forgot PIN code sent by VerifyNow, SMS only");
  check(/works for/.test(await pD.getByRole("timer").innerText()), "Forgot PIN: countdown shown");
  await pD.screenshot({ path: `${S}/su-forgot-code.png` });
  // A Forgot PIN code does not work for sign-up.
  const nF = (await checks()).length;
  const cross = await replay(pD, "signupCode-verify", { [wrong]: fm.code });
  check((await checks()).length === nF, "a Forgot PIN code is refused for sign-up (not even sent to VerifyNow)", cross.slice(0, 120));
  await pD.fill("#code", fm.code); await pD.waitForURL("**/today");
  check((await login(await page("10.0.0.26"), num("601"), "3691")) === "in", "Forgot PIN: new PIN works");
  check((await login(await page("10.0.0.27"), num("601"), "2580")) !== "in", "Forgot PIN: old PIN no longer works");
  check((await dayCount(e164("601"))) === dayBefore + 1, "sign-up and Forgot PIN codes counted together for the number", await dayCount(e164("601")));
  // A number without an account: the same screen, nothing sent.
  const pE = await page("10.0.0.9");
  const nE = (await sent()).length;
  await pE.goto(`${BASE}/forgot-pin`); await pE.fill("#phone", num("698")); await pE.fill("#pin", "3691"); await pE.fill("#pinAgain", "3691");
  await pE.getByRole("button", { name: "Send code" }).click(); await pE.locator("#code").waitFor();
  check((await sent()).length === nE, "Forgot PIN for a number without an account: same screen, no code sent");

  // ---- Logs: no code, no key ----
  const allCodes = (await sent()).map((x) => x.code);
  const srv = readFileSync(SRVLOG, "utf8");
  check(!allCodes.some((c) => srv.includes(c)), `no code in the server log (${allCodes.length} codes checked)`);
  check(!srv.includes("fake-verifynow-password") && !srv.includes(Buffer.from("fake-verifynow-password").toString("base64")) && !srv.includes("fake-token-"),
    "no VerifyNow key or token in the server log");
  const logs = JSON.stringify((await db.query(`SELECT * FROM "SmsLog" WHERE provider='verifynow'`)).rows);
  check(!allCodes.some((c) => logs.includes(`"${c}"`) || logs.includes(` ${c}`)), "no code in the SMS log");
  check((await sent()).every((x) => x.flowType === "SMS"), "every code asked by SMS only");
  writeFileSync(CAP, JSON.stringify(captured));
}

if (MODE === "termii") {
  // Termii is only for the reminder SMS: without VerifyNow, sign-up still needs the invite code.
  const p = await page("10.3.0.1");
  await p.goto(`${BASE}/signup`); await p.locator("#phone").waitFor();
  check((await p.locator("#invite").count()) === 1, "Termii without VerifyNow: invite box, no SMS code");
  await p.goto(`${BASE}/forgot-pin`); await settle(p);
  check((await p.getByRole("main").innerText()).includes("not available yet"), "Termii without VerifyNow: Forgot PIN not available");
  const out = await replay(p, "forgot", {});
  check(out.includes("not available yet"), "Forgot PIN action refuses without VerifyNow");
  check((await termiiMsgs()).length === 0, "no SMS through Termii");
}

if (MODE === "invite") {
  const p = await page("10.1.0.1");
  await p.goto(`${BASE}/signup`);
  check((await p.locator("#invite").count()) === 1, "invite box shown");
  await p.screenshot({ path: `${S}/su-invite.png` });
  await signupForm(p, num("701"), { invite: "WRONG-CODE" }); await settle(p);
  check((await alertText(p)).includes("invite code is not correct"), "wrong invite code: clear message", await alertText(p));
  check((await users(e164("701"))) === 0, "nothing saved");
  check((await db.query(`SELECT 1 FROM "PhoneVerification" WHERE phone=$1`, [e164("701")])).rowCount === 0, "no code row either");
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
  check(out.includes("not available yet"), "Forgot PIN action refuses without VerifyNow");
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
