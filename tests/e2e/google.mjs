// "Continue with Google" with a fake Google. Phone and PIN stay first; Google never joins itself to a
// phone account; only emails Google verified; new accounts only in SMS mode (invite and closed:
// Google only logs in accounts that have it); limits on new accounts per phone, network and app;
// a sign-in cannot be replayed or forged; no button without the keys, a note inside WhatsApp or
// Facebook; nothing personal in the server log.
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { BASE, GOOGLE, MODE, OUT, SERVER_LOG, connectDb, e164, googleSignIn, lastCode, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const REAL_POSTGRES = !/:5544\//.test(process.env.E2E_DATABASE_URL ?? "");
const run = String(Date.now()).slice(-6);
const sub = (n) => `g-${MODE}-${run}-${n}`;
const mail = (n) => `Farmer.${MODE}.${run}.${n}@Example.com`;
const ipBase = { sms: 40, termii: 41, invite: 42, closed: 43 }[MODE];
let ipCount = 0;
const nextIp = () => `10.${ipBase}.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

async function page(ip = nextIp(), opts = {}) {
  const ctx = await newContext(b, opts, { ip });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  return p;
}
const googleUser = async (s) => (await db.query(`SELECT id, phone, "pinHash", "googleEmail" FROM "User" WHERE "googleSub"=$1`, [s])).rows;
const mode = (q) => fetch(`${GOOGLE}/_mode?${q}`, { method: "POST" });
const resetGoogleCounts = () => db.query(`DELETE FROM "RateLimit" WHERE key LIKE 'google-%'`);
const alert = async (p) => ((await p.getByRole("alert").count()) ? (await p.getByRole("alert").first().innerText()).trim() : "");
/** The message inside Settings → Google (Settings has other alerts, e.g. blocked phone reminders). */
const gAlert = (p) => p.getByTestId("google-settings").getByRole("alert");
const hasGoogle = async (p) => (await p.getByTestId("google-option").count()) > 0;
await resetGoogleCounts();

// ---- No keys (termii mode): no button anywhere, and the route refuses ----
if (MODE === "termii") {
  const p = await page();
  for (const path of ["/login", "/signup"]) {
    await p.goto(`${BASE}${path}`);
    await p.waitForLoadState("networkidle");
    check(!(await hasGoogle(p)) && (await p.getByText("Continue with Google").count()) === 0, `no Google keys: no button on ${path}`);
  }
  await p.goto(`${BASE}/api/auth/google/start`);
  await p.waitForLoadState("networkidle");
  check(p.url().includes("/login?google=off") && (await alert(p)).includes("not available"), "no Google keys: start refused", await alert(p));
  check((await (await fetch(`${GOOGLE}/_auths`)).json()).length === 0, "no Google keys: nobody sent to Google");
  await b.close();
  await db.end();
  done();
  process.exit();
}

// ---- The login page: phone and PIN first, Google under it ----
{
  const p = await page();
  await p.goto(`${BASE}/login`);
  await p.waitForLoadState("networkidle");
  const phoneBox = await p.locator("#phone").boundingBox();
  const google = await p.getByRole("link", { name: "Continue with Google" }).boundingBox();
  check(phoneBox && google && google.y > phoneBox.y + 200, "login: phone and PIN first, Google under them", { phone: phoneBox?.y, google: google?.y });
  check((await p.getByRole("button", { name: "Log in" }).count()) === 1, "login: Log in button still there");
  await p.getByRole("link", { name: "Privacy" }).click();
  await p.waitForURL("**/privacy");
  await p.getByRole("heading", { name: "Who handles it" }).waitFor();
  check((await p.getByRole("heading", { name: "Who handles it" }).count()) === 1, "login links to the privacy page");
  const privacy = await p.getByRole("main").innerText();
  check(privacy.includes("Bredda is run by [name to be added]"), "privacy: a clear place for who runs Bredda");
  check(privacy.includes("Bredda never saves the codes") && !privacy.includes("never sees") && privacy.includes("Your PIN, scrambled before it is saved."), "privacy: codes never saved, PIN scrambled before it is saved");
  check(privacy.includes("kept for 90 days"), "privacy: SMS records kept 90 days");
  if (MODE === "sms") check(privacy.includes("Termii") && privacy.includes("reminder texts"), "privacy, reminder texts on: Termii and texts mentioned");
  else check(!/Termii|reminder texts|text Bredda sends/.test(privacy), `privacy, ${MODE} (texts off): no Termii, no reminder texts`);
  if (MODE === "sms") await p.screenshot({ path: `${OUT}/privacy.png`, fullPage: true });
  await p.goto(`${BASE}/login`);
  await p.screenshot({ path: `${OUT}/google-login-${MODE}.png`, fullPage: true });
  await p.goto(`${BASE}/signup`);
  await p.waitForLoadState("networkidle");
  if (MODE === "sms") {
    check(await hasGoogle(p), "sms mode: Google on the sign-up page");
    check((await p.getByTestId("google-option").innerText()).includes("add Google in Settings"), "sign-up: hint for farmers who already use their phone");
  } else {
    check(!(await hasGoogle(p)), `${MODE} mode: no Google on the sign-up page`);
  }
  await p.context().close();
}

// ---- Invite and closed: Google only logs in accounts that have it ----
if (MODE === "invite" || MODE === "closed") {
  const s = sub("existing");
  await db.query(`INSERT INTO "User"(id, "googleSub", "googleEmail", "updatedAt") VALUES ($1, $2, $3, now())`, [`u-${s}`, s, "old@example.com"]);
  const p = await page();
  await googleSignIn(p, { sub: s, email: mail("existing") });
  check(new URL(p.url()).pathname === "/today", `${MODE}: Google account that has Bredda logs in`, p.url());
  await p.goto(`${BASE}/settings`);
  await p.waitForLoadState("networkidle");
  check((await p.getByTestId("add-phone").count()) === 0, `${MODE}: no Add a phone number without SMS codes`);
  const p2 = await page();
  await googleSignIn(p2, { sub: sub("new"), email: mail("new") });
  check(p2.url().includes("/login?google=no-account"), `${MODE}: a new Google account is not let in`, p2.url());
  check((await alert(p2)).includes("Log in with your phone number and PIN, then add Google in Settings"), `${MODE}: says how to add Google`, await alert(p2));
  check((await googleUser(sub("new"))).length === 0, `${MODE}: no account made`);
}

if (MODE === "sms") {
  // ---- A new Google account, then the same one again ----
  const p = await page();
  await googleSignIn(p, { sub: sub(1), email: mail(1) });
  check(p.url().endsWith("/today?welcome=google"), "new Google account: logged in, on Today", p.url());
  let rows = await googleUser(sub(1));
  check(rows.length === 1 && rows[0].phone === null && rows[0].pinHash === null, "new Google account: no phone number or PIN needed");
  check(rows[0]?.googleEmail === mail(1).toLowerCase(), "email kept, in small letters", rows[0]?.googleEmail);
  const p2 = await page();
  await googleSignIn(p2, { sub: sub(1), email: "changed." + mail(1) });
  rows = await googleUser(sub(1));
  check(new URL(p2.url()).pathname === "/today" && rows.length === 1, "same Google account again: logs in to the same account", p2.url());
  check(rows[0]?.googleEmail === ("changed." + mail(1)).toLowerCase(), "a changed Gmail address is updated, the account stays");

  // ---- Never joined to a phone account by itself ----
  const pp = await page();
  await signUp(pp, phone("611"), "4826");
  const pg = await page();
  await googleSignIn(pg, { sub: sub("phone-owner"), email: mail("phone-owner") });
  const phoneRow = (await db.query(`SELECT "googleSub" FROM "User" WHERE phone=$1`, [e164("611")])).rows[0];
  check(phoneRow && phoneRow.googleSub === null, "Google never joins itself to a phone account", phoneRow);
  check((await googleUser(sub("phone-owner"))).length === 1, "the Google sign-in got its own account");

  // ---- Settings: add Google to a phone account, after the PIN ----
  {
    await pp.goto(`${BASE}/settings`);
    await pp.waitForLoadState("networkidle");
    const box = pp.getByTestId("google-settings");
    check((await box.getByRole("button", { name: "Add Google" }).count()) === 1 && (await pp.locator("#google-pin").count()) === 0, "phone account: Settings shows only an Add Google button");
    await box.getByRole("button", { name: "Add Google" }).click();
    check((await box.innerText()).includes("Type your PIN to add Google"), "tapped: the form asks for the PIN first");
    await pp.fill("#google-pin", "1111");
    await pp.getByRole("button", { name: "Continue with Google" }).click();
    await gAlert(pp).waitFor();
    check((await gAlert(pp).innerText()).includes("That PIN is not correct") && pp.url().startsWith(BASE), "wrong PIN: not sent to Google", await gAlert(pp).innerText());
    await pp.fill("#google-pin", "4826");
    await pp.getByRole("button", { name: "Continue with Google" }).click();
    await pp.waitForURL(`${GOOGLE}/**`);
    await pp.fill("#g-sub", sub("added"));
    await pp.fill("#g-email", mail("added"));
    await pp.click("#g-continue");
    await pp.waitForURL(`${BASE}/settings**`);
    await pp.waitForLoadState("networkidle");
    check(pp.url().endsWith("/settings?google=added") && (await pp.getByRole("status").first().innerText()).includes("Google is added"), "right PIN: Google added, says so", pp.url());
    const row = (await db.query(`SELECT phone, "googleSub", "googleEmail" FROM "User" WHERE phone=$1`, [e164("611")])).rows[0];
    check(row?.googleSub === sub("added") && row?.googleEmail === mail("added").toLowerCase(), "added to this account, phone kept", row);
    check((await pp.getByTestId("google-settings").innerText()).includes(mail("added").toLowerCase()), "Settings shows the Google email");
    await pp.screenshot({ path: `${OUT}/google-settings-added.png`, fullPage: true });
    const again = await page();
    await googleSignIn(again, { sub: sub("added"), email: mail("added") });
    const phoneUserId = (await db.query(`SELECT id FROM "User" WHERE phone=$1`, [e164("611")])).rows[0].id;
    check(new URL(again.url()).pathname === "/today" && (await googleUser(sub("added")))[0]?.id === phoneUserId, "then Google logs in to the same phone account");

    // Someone else's Google account cannot be added.
    const other = await page();
    await signUp(other, phone("612"), "5937");
    await other.goto(`${BASE}/settings`);
    await other.getByRole("button", { name: "Add Google" }).click();
    await other.fill("#google-pin", "5937");
    await other.getByRole("button", { name: "Continue with Google" }).click();
    await other.waitForURL(`${GOOGLE}/**`);
    await other.fill("#g-sub", sub(1));
    await other.fill("#g-email", mail(1));
    await other.click("#g-continue");
    await other.waitForURL(`${BASE}/settings**`);
    await other.waitForLoadState("networkidle");
    const otherRow = (await db.query(`SELECT "googleSub" FROM "User" WHERE phone=$1`, [e164("612")])).rows[0];
    check(other.url().endsWith("/settings?google=taken") && otherRow.googleSub === null && (await googleUser(sub(1))).length === 1, "a Google account already used by another account: refused, nothing moved", other.url());
    const takenMsg = other.getByRole("alert").filter({ hasText: "already used by another Bredda account" });
    await takenMsg.waitFor().catch(() => {});
    check((await takenMsg.count()) === 1, "says that Google account is already used");

    // 5 wrong PINs lock it, here and on the login page.
    await other.getByRole("button", { name: "Add Google" }).click();
    for (let i = 0; i < 5; i++) {
      await other.fill("#google-pin", "0000");
      await Promise.all([
        other.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/settings")),
        other.getByRole("button", { name: "Continue with Google" }).click(),
      ]);
      await other.waitForLoadState("networkidle");
    }
    check((await gAlert(other).innerText()).includes("Too many wrong PINs"), "5 wrong PINs in Settings: locked", await gAlert(other).innerText());
    // Prisma stores UTC without a time zone, so compare in the database.
    const locked = (await db.query(`SELECT "lockedUntil" > (now() AT TIME ZONE 'UTC') AS v FROM "User" WHERE phone=$1`, [e164("612")])).rows[0].v;
    check(locked === true, "the same lock as the login page");
    await db.query(`UPDATE "User" SET "lockedUntil"=NULL, "failedPinAttempts"=0 WHERE phone=$1`, [e164("612")]);

    // Remove Google: PIN again; the phone number and PIN stay.
    await pp.getByRole("button", { name: "Remove Google" }).click();
    await pp.fill("#remove-pin", "4826");
    await pp.getByRole("button", { name: "Remove Google" }).click();
    await pp.getByText("Google is removed").waitFor();
    const removed = (await db.query(`SELECT phone, "googleSub" FROM "User" WHERE id=$1`, [phoneUserId])).rows[0];
    check(removed.googleSub === null && removed.phone === e164("611"), "Remove Google: Google gone, phone and PIN kept", removed);
  }

  // ---- Settings for a Google-only account, outside Nigeria ----
  {
    const ctx = await newContext(b, { timezoneId: "Europe/London" }, { ip: nextIp() });
    const pl = await ctx.newPage();
    await googleSignIn(pl, { sub: sub("london"), email: mail("london") });
    const note = pl.getByTestId("time-zone-note");
    check((await note.count()) === 1 && (await note.innerText()).includes("Where you are, that is 06:00 and 17:00"), "outside Nigeria: Today says reminders follow Nigerian time", (await note.count()) ? await note.innerText() : "none");
    await pl.goto(`${BASE}/settings`);
    await pl.waitForLoadState("networkidle");
    const text = await pl.getByRole("main").innerText();
    check(!/0\d{3} \d{3} \d{4}/.test(text) && !/Remove Google/.test(text) && !/SMS reminders/.test(text), "Google-only: no phone number, no SMS switch, Google cannot be removed");
    check(text.includes(mail("london").toLowerCase()), "Google-only: Settings shows the Google email");
    check((await pl.getByTestId("time-zone-note").count()) === 1, "outside Nigeria: the note is in Settings too");
    await pl.screenshot({ path: `${OUT}/google-settings-only-google.png`, fullPage: true });
    // Add a phone number: a number with an account is refused; a new one gets a code, then works.
    const add = pl.getByTestId("add-phone");
    const addButton = add.getByRole("button", { name: /Add phone number/ });
    check((await addButton.count()) === 1 && (await pl.locator("#add-phone").count()) === 0, "Google-only: Settings shows only an Add phone number button");
    check((await addButton.innerText()).includes("Nigerian numbers only"), "next to it: Nigerian numbers only", await addButton.innerText());
    await addButton.click();
    check((await add.innerText()).includes("get reminder texts"), "reminder texts on: the form mentions them");
    const sentBefore = (await db.query(`SELECT count(*)::int n FROM "SmsLog" WHERE purpose='ADD_PHONE'`)).rows[0].n;
    await pl.fill("#add-phone", phone("611"));
    await pl.fill("#add-pin", "7391");
    await pl.fill("#add-pin-again", "7391");
    await pl.getByRole("button", { name: "Send code" }).click();
    await add.getByRole("alert").waitFor();
    check((await add.getByRole("alert").innerText()).includes("already has a Bredda account"), "a number that has an account: refused", await add.getByRole("alert").innerText());
    check((await db.query(`SELECT count(*)::int n FROM "SmsLog" WHERE purpose='ADD_PHONE'`)).rows[0].n === sentBefore, "and no SMS sent");
    await pl.fill("#add-phone", phone("613"));
    await pl.fill("#add-pin", "7391");
    await pl.fill("#add-pin-again", "7391");
    await pl.getByRole("button", { name: "Send code" }).click();
    await pl.locator("#code").waitFor();
    await pl.screenshot({ path: `${OUT}/google-settings-add-phone-code.png`, fullPage: true });

    // Another Google account asking a code for the same number straight away: the number's wait applies.
    const rival = await page();
    await googleSignIn(rival, { sub: sub("rival"), email: mail("rival") });
    await rival.goto(`${BASE}/settings`);
    await rival.getByRole("button", { name: /Add phone number/ }).click();
    await rival.fill("#add-phone", phone("613"));
    await rival.fill("#add-pin", "2468");
    await rival.fill("#add-pin-again", "2468");
    await rival.getByRole("button", { name: "Send code" }).click();
    await rival.getByTestId("add-phone").getByRole("alert").waitFor();
    check((await rival.getByTestId("add-phone").getByRole("alert").innerText()).includes("Please wait"), "same number from another account at once: must wait, like sign-up", await rival.getByTestId("add-phone").getByRole("alert").innerText());

    await pl.fill("#code", await lastCode(e164("613")));
    await pl.waitForURL(`${BASE}/settings?phone=added`);
    await pl.waitForLoadState("networkidle");
    const londonRow = (await db.query(`SELECT id, phone, "pinHash" IS NOT NULL AS pin FROM "User" WHERE "googleSub"=$1`, [sub("london")])).rows[0];
    check(londonRow.phone === e164("613") && londonRow.pin, "right code: number and PIN added to the Google account", londonRow.phone);
    check((await pl.getByRole("status").first().innerText()).includes("phone number is added"), "says so");
    const viaPhone = await page();
    await viaPhone.goto(`${BASE}/login`);
    await viaPhone.fill("#phone", phone("613"));
    await viaPhone.fill("#pin", "7391");
    await viaPhone.getByRole("button", { name: "Log in" }).click();
    await viaPhone.waitForURL("**/today");
    const viaPhoneUser = (await db.query(`SELECT "userId" FROM "Session" ORDER BY "createdAt" DESC LIMIT 1`)).rows[0].userId;
    check(viaPhoneUser === londonRow.id, "then the phone number and PIN log in to the same account");
    await pl.goto(`${BASE}/settings`);
    await pl.waitForLoadState("networkidle");
    check((await pl.getByRole("button", { name: "Remove Google" }).count()) === 1 && (await pl.getByTestId("add-phone").count()) === 0, "with a phone number now: Remove Google offered, no Add phone, no Remove phone");
    check((await pl.getByText("Remove phone").count()) === 0, "no Remove phone");

    const lagos = await newContext(b, { timezoneId: "Africa/Lagos" }, { ip: nextIp() });
    const pn = await lagos.newPage();
    await googleSignIn(pn, { sub: sub("lagos"), email: mail("lagos") });
    check((await pn.getByTestId("time-zone-note").count()) === 0, "in Nigeria: no time note");
  }

  // ---- Only emails Google verified; cancel ----
  const pu = await page();
  await googleSignIn(pu, { sub: sub("unverified"), email: mail("unverified"), verified: false });
  check(pu.url().includes("/login?google=unverified") && (await googleUser(sub("unverified"))).length === 0, "unverified email: refused, no account", await alert(pu));
  const pc = await page();
  await googleSignIn(pc, { sub: sub("cancel"), email: mail("cancel"), cancel: true });
  check(pc.url().includes("/login?google=cancelled") && (await alert(pc)).includes("cancelled"), "cancel on Google: back to log in", await alert(pc));

  // ---- Replayed or forged sign-ins ----
  const pr = await page();
  let callback = "";
  pr.on("request", (r) => { if (r.url().includes("/api/auth/google/callback")) callback = r.url(); });
  await googleSignIn(pr, { sub: sub("replay"), email: mail("replay") });
  await pr.context().clearCookies();
  await pr.goto(callback);
  await pr.waitForLoadState("networkidle");
  check(pr.url().includes("/login?google=expired"), "the same answer from Google twice: refused", pr.url());
  const pf = await page();
  await pf.goto(`${BASE}/api/auth/google/start`);
  await pf.waitForURL(`${GOOGLE}/**`);
  await pf.goto(`${BASE}/api/auth/google/callback?state=forged&code=x`);
  await pf.waitForLoadState("networkidle");
  check(pf.url().includes("/login?google=expired"), "a state this browser did not start: refused", pf.url());
  const pfo = await page();
  await pfo.goto(callback.replace(/code=[^&]+/, "code=other"));
  await pfo.waitForLoadState("networkidle");
  check(pfo.url().includes("/login?google=expired") && (await pfo.context().cookies()).every((c) => c.name !== "bredda_session"), "another browser using that answer: refused, not logged in");

  // ---- Answers from Google that must not be trusted ----
  for (const [tamper, label] of [["nonce", "wrong nonce"], ["aud", "token for another app"], ["iss", "token not from Google"], ["expired", "expired token"]]) {
    await mode(`tamper=${tamper}`);
    const pt = await page();
    await googleSignIn(pt, { sub: sub(`t-${tamper}`), email: mail(`t-${tamper}`) });
    check(pt.url().includes("/login?google=failed") && (await googleUser(sub(`t-${tamper}`))).length === 0, `${label}: refused, no account`, pt.url());
  }
  await mode("tamper=&token=down");
  const pd = await page();
  await googleSignIn(pd, { sub: sub("down"), email: mail("down") });
  check(pd.url().includes("/login?google=failed") && (await alert(pd)).includes("did not work"), "Google down: clear message", await alert(pd));
  await mode("token=ok");

  // ---- Limits on new accounts ----
  await resetGoogleCounts();
  {
    // One phone: 3 new accounts a day; the 4th is refused, but a Google account that has Bredda still logs in.
    const pl = await page();
    const outcomes = [];
    for (let i = 1; i <= 4; i++) {
      await pl.context().clearCookies({ name: "bredda_session" });
      await googleSignIn(pl, { sub: sub(`dev-${i}`), email: mail(`dev-${i}`) });
      outcomes.push(new URL(pl.url()).pathname + new URL(pl.url()).search);
    }
    check(outcomes.slice(0, 3).every((u) => u.startsWith("/today")) && outcomes[3] === "/login?google=device", "one phone: 3 new Google accounts, the 4th refused", outcomes);
    check((await alert(pl)).includes("from this phone today"), "one phone: says so", await alert(pl));
    await googleSignIn(pl, { sub: sub(1), email: "changed." + mail(1) });
    check(new URL(pl.url()).pathname === "/today", "after the limit, an existing Google account still logs in", pl.url());
  }
  await resetGoogleCounts();
  {
    // One network: 10 new accounts a day (default), from different phones.
    const ip = "10.40.200.1";
    const results = [];
    for (let i = 1; i <= 11; i++) {
      const pn = await page(ip);
      await googleSignIn(pn, { sub: sub(`net-${i}`), email: mail(`net-${i}`) });
      results.push(pn.url().includes("/today"));
      if (i === 11) check((await alert(pn)).includes("from this network today"), "one network: says so", await alert(pn));
      await pn.context().close();
    }
    check(results.filter(Boolean).length === 10 && !results[10], "one network: 10 new Google accounts, the 11th refused", results.filter(Boolean).length);
  }
  await resetGoogleCounts();
  {
    // 15 phones on one network choosing their Google account at the same moment.
    const ip = "10.40.201.1";
    const pages = await Promise.all(Array.from({ length: 15 }, () => page(ip)));
    for (const [i, pn] of pages.entries()) {
      await pn.goto(`${BASE}/login`);
      await pn.getByRole("link", { name: "Continue with Google" }).click();
      await pn.waitForURL(`${GOOGLE}/**`);
      await pn.fill("#g-sub", sub(`rush-${i}`));
      await pn.fill("#g-email", mail(`rush-${i}`));
    }
    const statuses = [];
    for (const pn of pages) pn.on("response", (r) => { if (r.url().includes("/api/auth/google/callback")) statuses.push(r.status()); });
    await Promise.all(pages.map(async (pn) => { await pn.click("#g-continue"); await pn.waitForURL((u) => u.origin === new URL(BASE).origin && !u.pathname.startsWith("/api/")); }));
    const made = (await db.query(`SELECT count(*)::int n FROM "User" WHERE "googleSub" LIKE $1`, [`${sub("rush-")}%`])).rows[0].n;
    check(made <= 10, "15 new Google accounts at once from one network: at most 10 made", made);
    if (REAL_POSTGRES) check(statuses.every((s) => s === 303), "no server errors", statuses.join(","));
    else console.log(`INFO answer statuses (PGlite): ${statuses.join(",")}`);
    await Promise.all(pages.map((pn) => pn.context().close()));
  }
  await resetGoogleCounts();
  {
    // The same Google account from 5 phones at once: one account.
    const pages = await Promise.all(Array.from({ length: 5 }, () => page()));
    for (const pn of pages) {
      await pn.goto(`${BASE}/login`);
      await pn.getByRole("link", { name: "Continue with Google" }).click();
      await pn.waitForURL(`${GOOGLE}/**`);
      await pn.fill("#g-sub", sub("twice"));
      await pn.fill("#g-email", mail("twice"));
    }
    await Promise.all(pages.map(async (pn) => { await pn.click("#g-continue"); await pn.waitForURL((u) => u.origin === new URL(BASE).origin && !u.pathname.startsWith("/api/")); }));
    check((await googleUser(sub("twice"))).length === 1, "same Google account from 5 phones at once: one account");
    const landed = pages.map((pn) => new URL(pn.url()).pathname);
    if (REAL_POSTGRES) check(landed.every((x) => x === "/today"), "all 5 logged in", landed);
    else console.log(`INFO same account at once (PGlite): ${landed.join(",")}`);
    await Promise.all(pages.map((pn) => pn.context().close()));
  }
  {
    // The whole app's daily limit.
    const dayStartUtc = new Date(Math.floor((Date.now() + 3600e3) / 864e5) * 864e5 - 3600e3).toISOString().replace("Z", "");
    await db.query(`INSERT INTO "RateLimit"(key,"windowStart",count) VALUES ('google-signup:all', $1::timestamp, 1000)
      ON CONFLICT (key,"windowStart") DO UPDATE SET count = 1000`, [dayStartUtc]);
    const pa = await page();
    await googleSignIn(pa, { sub: sub("app"), email: mail("app") });
    check(pa.url().includes("/login?google=app") && (await googleUser(sub("app"))).length === 0, "the app's daily limit: refused, no account", await alert(pa));
    await resetGoogleCounts();
  }

  // ---- Inside WhatsApp or Facebook ----
  {
    const android = await page(nextIp(), { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 WhatsApp/2.24.1" });
    await android.goto(`${BASE}/login`);
    await android.waitForLoadState("networkidle");
    const open = android.getByRole("link", { name: "Open in Chrome" });
    check((await android.getByRole("link", { name: "Continue with Google" }).count()) === 0 && (await open.count()) === 1, "inside WhatsApp (Android): no Google button, Open in Chrome instead");
    check((await open.getAttribute("href"))?.startsWith("intent://localhost:3918/login#Intent;scheme=https;package=com.android.chrome"), "Open in Chrome opens this page in Chrome", await open.getAttribute("href"));
    check((await android.getByTestId("google-in-app").innerText()).includes("does not work inside WhatsApp or Facebook"), "inside WhatsApp: says why");
    check((await android.locator("#phone").count()) === 1, "inside WhatsApp: phone and PIN still there");
    await android.screenshot({ path: `${OUT}/google-in-app-android.png`, fullPage: true });
    const ios = await page(nextIp(), { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0]" });
    await ios.goto(`${BASE}/login`);
    await ios.waitForLoadState("networkidle");
    check((await ios.getByRole("button", { name: "Copy link" }).count()) === 1 && (await ios.getByText("Open Bredda in Safari").count()) === 1, "inside Facebook (iPhone): Copy link, open in Safari");
    const iphone = await page(nextIp(), { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83" });
    await iphone.goto(`${BASE}/login`);
    await iphone.waitForLoadState("networkidle");
    check((await iphone.getByRole("link", { name: "Continue with Google" }).count()) === 1, "installed app on iPhone (no Safari in its name): Google button shown");
  }

  // ---- Too many taps on the button from one network ----
  {
    const ip = "10.40.202.1";
    for (let i = 0; i < 60; i++) await fetch(`${BASE}/api/auth/google/start`, { redirect: "manual", headers: { "x-forwarded-for": ip } });
    const r = await fetch(`${BASE}/api/auth/google/start`, { redirect: "manual", headers: { "x-forwarded-for": ip } });
    check(r.headers.get("location")?.endsWith("/login?google=busy"), "61st tap in an hour from one network: refused", r.headers.get("location"));
  }
}

// ---- The server log: which limit, never an email, a Google ID or an IP ----
{
  const log = SERVER_LOG ? readFileSync(SERVER_LOG, "utf8") : "";
  check(!/example\.com/i.test(log) && !log.includes(`g-${MODE}-${run}`), "no email or Google ID in the server log");
  const lines = log.split("\n").filter((l) => l.includes("[google-limit]"));
  if (MODE === "sms") {
    for (const kind of ["device", "network", "app"]) check(lines.some((l) => l.trim() === `[google-limit] ${kind}`), `limit logged as "[google-limit] ${kind}"`);
  }
  check(lines.every((l) => /^\s*\[google-limit\] (device|network|app)\s*$/.test(l)), "those lines hold nothing else", lines.find((l) => !/^\s*\[google-limit\] (device|network|app)\s*$/.test(l)));
}

await b.close();
await db.end();
done();
