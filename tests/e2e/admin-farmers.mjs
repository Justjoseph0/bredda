// Admin part 3: Farmers. The farmer's own "About you" (a card on Today from the day after the
// first animal, Save or Skip, once; and Settings), then the admin list (search, filters, masked phones, late jobs in red), a farmer's
// page (full phone only there, opening it in the History), and every action: unlock, log out
// phones, block and unblock (with what it does to logging in and reminders), and delete (owners
// only, signing in again, typing DELETE; refused on the server for support). Fake farmers only.
import { chromium } from "playwright";
import { copyFileSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import {
  BASE,
  GOOGLE,
  OUT,
  TODAY,
  VERIFYNOW,
  addDays,
  adminSignIn,
  connectDb,
  e164,
  googleSignIn,
  logIn,
  makeAnimal,
  makeFarmer,
  makeJob,
  newContext,
  phone,
  runCron,
  signUp,
  suite,
} from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const SHOTS = new URL("../../photo-options/shots/", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const LAPTOP = { viewport: { width: 1366, height: 900 } };
const PHONE = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const OWNER = { sub: "google-owner-1", email: "owner@bredda.test" };
const SUPPORT = { sub: "google-support-3", email: "support3@bredda.test" };
let ip = 0;

async function shot(page, name, fullPage = true) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
  copyFileSync(`${OUT}/${name}.png`, `${SHOTS}/${name}.png`);
}
const farmerPage = async (page, id, query = "") => {
  await page.goto(`${BASE}/admin/farmers/${id}${query}`);
  await page.getByRole("link", { name: "← Farmers" }).waitFor();
  await page.locator("h1").first().waitFor();
};
const audits = async (action, farmerId) =>
  (await db.query(`SELECT "staffEmail", "farmerLabel", details FROM "AdminAudit" WHERE action=$1 AND "farmerId"=$2 ORDER BY at`, [action, farmerId])).rows;
const userRow = async (id) => (await db.query(`SELECT * FROM "User" WHERE id=$1`, [id])).rows[0];
const sessions = async (id) => Number((await db.query(`SELECT count(*) n FROM "Session" WHERE "userId"=$1`, [id])).rows[0].n);
const local = (e) => `0${e.slice(4, 7)} ${e.slice(7, 10)} ${e.slice(10)}`;
/** A farmer page's whole text, to check what is and is not on it. */
const textOf = async (page) => page.locator("main").innerText();

// ======== The farmer's side: "About you" ========
const ngoziPhone = phone("781");
const ngoziE164 = e164("781");
let ngozi;
/** Adds her first animal through the form; returns the animal's id. */
async function firstAnimal(p, name, type) {
  await p.goto(`${BASE}/animals/new`);
  await p.check(`input[name=type][value=${type}]`, { force: true });
  await p.check("input[name=sex][value=FEMALE]", { force: true });
  await p.fill("#name", name);
  await p.check("input[name=ageMode][value=age]", { force: true });
  await p.fill("#ageYears", "2");
  await p.click("button[type=submit]");
  await p.waitForURL((u) => u.pathname !== "/animals/new");
  return new URL(p.url()).pathname.split("/").pop();
}
/** Moves an animal's saving back a day, as if it was added yesterday. */
const addedYesterday = (id) => db.query(`UPDATE "Animal" SET "createdAt"="createdAt" - interval '1 day' WHERE id=$1`, [id]);
const card = (p) => p.getByRole("region", { name: "About you" });
const openToday = async (p) => {
  await p.goto(`${BASE}/today`);
  await p.locator("h1").first().waitFor();
  await p.waitForLoadState("networkidle");
};
{
  // Skipped: shown once, never again.
  const ctx = await newContext(b, PHONE, { ip: `10.61.0.${++ip}` });
  const p = await ctx.newPage();
  await signUp(p, phone("782"), "2580");
  const amara = await firstAnimal(p, "Amara", "PIG");
  const crossQ = await p.getByRole("heading", { name: "When did you cross her?" }).waitFor({ timeout: 8000 }).then(() => true, () => false);
  check(/\/animals\/[^/]+$/.test(p.url()) && crossQ, "after the first animal: straight to her page, \"When did you cross her?\"", p.url());
  await openToday(p);
  check((await card(p).count()) === 0, "Today, the same day: no \"About you\"");
  await addedYesterday(amara);
  await openToday(p);
  const states = await card(p).locator("#about-state option").allInnerTexts();
  check(
    (await card(p).getByRole("button", { name: "Skip" }).isVisible()) && (await card(p).getByRole("button", { name: "Save" }).isVisible()) && states.includes("Lagos") && states.includes("Outside Nigeria"),
    "Today, from the next day: a small \"About you\" card with name, state, Save and Skip; states include Outside Nigeria",
    states.length,
  );
  await card(p).scrollIntoViewIfNeeded();
  await shot(p, "farmer-phone-today-about-you", false);
  await shot(p, "farmer-phone-today-about-you-full");
  await card(p).getByRole("button", { name: "Skip" }).click();
  await p.waitForLoadState("networkidle");
  await openToday(p);
  const skipped = (await db.query(`SELECT name, state, "profileAskedAt" FROM "User" WHERE phone=$1`, [e164("782")])).rows[0];
  check(skipped.profileAskedAt && !skipped.name && !skipped.state && (await card(p).count()) === 0, "Skip: nothing saved, and the card never shows again", skipped);
  await ctx.close();
}
{
  // Answered on Today, then changed in Settings.
  const ctx = await newContext(b, PHONE, { ip: `10.61.0.${++ip}` });
  const p = await ctx.newPage();
  await signUp(p, ngoziPhone, "1357");
  await addedYesterday(await firstAnimal(p, "Ugo", "GOAT"));
  await openToday(p);
  await card(p).getByLabel(/Your name/).fill("  Ngozi   Okafor ");
  await card(p).locator("#about-state").selectOption("Enugu");
  await card(p).getByRole("button", { name: "Save" }).click();
  await p.waitForLoadState("networkidle");
  await openToday(p);
  ngozi = (await db.query(`SELECT id, name, state FROM "User" WHERE phone=$1`, [ngoziE164])).rows[0];
  check(ngozi.name === "Ngozi Okafor" && ngozi.state === "Enugu" && (await card(p).count()) === 0, "Save: name (spaces tidied) and state saved; the card is gone", ngozi);

  await p.goto(`${BASE}/settings`);
  await p.getByRole("heading", { name: "About you" }).waitFor();
  check((await p.getByLabel(/Your name/).inputValue()) === "Ngozi Okafor" && (await p.locator("#about-state").inputValue()) === "Enugu", "Settings shows them");
  await p.selectOption("#about-state", "Outside Nigeria");
  await p.getByRole("button", { name: "Save", exact: true }).click();
  await p.getByText("Saved.").waitFor();
  check((await userRow(ngozi.id)).state === "Outside Nigeria", "Settings: changed to Outside Nigeria");
  await p.locator("#about-state").scrollIntoViewIfNeeded();
  await shot(p, "farmer-phone-settings-about-you");
  await p.selectOption("#about-state", "Enugu");
  await p.getByRole("button", { name: "Save", exact: true }).click();
  await p.getByText("Saved.").waitFor();
  await ctx.close();
}

// ======== Fake farmers for the admin ========
const UTC = (n) => `($${n}::timestamptz AT TIME ZONE 'UTC')`;
const DAY = 86_400_000;
async function fake(three, { name = null, state = null, joinedDaysAgo = 30, email = null, noPhone = false } = {}) {
  const f = await makeFarmer(db, e164(three));
  const sub = email ? `google-${randomBytes(4).toString("hex")}` : null;
  await db.query(`UPDATE "User" SET name=$2, state=$3, "createdAt"=${UTC(4)}, "googleEmail"=$5, "googleSub"=$6, phone=CASE WHEN $7 THEN NULL ELSE phone END, "pinHash"=CASE WHEN $7 THEN NULL ELSE "pinHash" END WHERE id=$1`, [
    f.userId, name, state, new Date(Date.now() - joinedDaysAgo * DAY).toISOString(), email, sub, noPhone,
  ]);
  return { ...f, sub, e164: noPhone ? null : e164(three) };
}
const visit = (userId, daysAgo) =>
  db.query(`INSERT INTO "FarmerDay" ("userId", date, "firstAt") VALUES ($1, $2, ${UTC(3)}) ON CONFLICT DO NOTHING`, [userId, addDays(TODAY, -daysAgo), new Date(Date.now() - daysAgo * DAY).toISOString()]);

// Long ago, so "not active" is counted.
await visit((await fake("790", { joinedDaysAgo: 200 })).userId, 60);
const chidi = await fake("783", { name: "Chidi Rabbits", state: "Oyo", joinedDaysAgo: 40 });
await makeAnimal(db, chidi.userId, { name: "Fluffy", type: "RABBIT" });
await visit(chidi.userId, 20); // not active for 14 days
const late = await fake("784", { name: "Late Lami", state: "Kano", joinedDaysAgo: 50 });
await makeJob(db, await makeAnimal(db, late.userId, { name: "Halima" }), "HEAT_CHECK", addDays(TODAY, -5));
await visit(late.userId, 1);
const googleOnly = await fake("785", { name: "Gbenga Google", email: "gbenga.farm@gmail.test", noPhone: true, joinedDaysAgo: 10 });
const smsFan = await fake("786", { name: "Sade Sms", state: "Lagos" });
await db.query(`UPDATE "User" SET "reminderSmsEnabled"=true WHERE id=$1`, [smsFan.userId]);
await makeJob(db, await makeAnimal(db, smsFan.userId, { name: "Tinu" }), "HEAT_CHECK", TODAY);
// A code that must never show on the admin.
await db.query(`INSERT INTO "SmsLog" (id, "userId", phone, purpose, message, status, provider) VALUES ($1, $2, $3, 'PIN_RESET', 'Your Bredda code is 864209', 'SENT', 'verifynow')`, [
  `e2e_sms_${randomBytes(4).toString("hex")}`, ngozi.id, ngoziE164,
]);

// ======== Admin: owner on a laptop, support on a phone ========
const lap = await (await newContext(b, LAPTOP, { ip: `10.61.1.${++ip}` })).newPage();
lap.setDefaultTimeout(15000);
await adminSignIn(lap, OWNER);
await db.query(`INSERT INTO "Staff" (id, email, role, "addedByEmail") VALUES ('e2e_staff_support3', $1, 'SUPPORT', $2) ON CONFLICT DO NOTHING`, [SUPPORT.email, OWNER.email]);
const sup = await (await newContext(b, PHONE, { ip: `10.61.1.${++ip}` })).newPage();
sup.setDefaultTimeout(15000);
await adminSignIn(sup, SUPPORT);

// ---- The list ----
const list = async (page, query = "") => {
  await page.goto(`${BASE}/admin/farmers${query}`);
  await page.getByRole("status").filter({ hasText: /farmer/ }).waitFor();
  const items = page.getByRole("list", { name: "Farmers" });
  return (await items.count()) ? items.innerText() : "";
};
let all = await list(lap);
check(all.includes("Ngozi Okafor") && all.includes(`0803 ••• ${ngoziE164.slice(-4)}`), "list: name, and the phone with its middle hidden", all.slice(0, 120).replace(/\n+/g, " | "));
check(!all.includes(ngoziE164) && !all.includes(local(ngoziE164)) && !all.includes(ngoziE164.slice(4)), "list: never a whole phone number");
check((await list(lap, "?q=gbenga")).includes("gbenga.farm@gmail.test"), "list: email for a farmer with no phone");
await list(lap, "?state=Kano");
const lateRow = lap.getByRole("list", { name: "Farmers" }).getByRole("listitem").filter({ hasText: "Late Lami" });
check((await lateRow.innerText()).includes("1 late") && (await lateRow.locator(".text-red-800:visible").count()) === 1, "list: late jobs in red", await lateRow.innerText());
check((await lap.getByRole("list", { name: "Farmers" }).getByRole("listitem").filter({ hasText: "Late Lami" }).innerText()).includes("Yesterday"), "list: last seen");
await list(lap);
await shot(lap, "admin-laptop-farmers");
check(await lap.getByRole("combobox", { name: "State" }).isVisible(), "laptop: the filters are always in the search row");

// ---- On a phone: search box only, filters behind "Filter"; three short lines per farmer ----
await list(sup);
const stateBox = sup.getByRole("combobox", { name: "State" });
check((await sup.getByRole("searchbox", { name: "Search" }).isVisible()) && !(await stateBox.isVisible()), "phone: only the search box shows; State, Animal and Show are hidden");
await sup.getByRole("button", { name: "Filter" }).click();
check((await stateBox.isVisible()) && (await sup.getByRole("combobox", { name: "Animal" }).isVisible()) && (await sup.getByRole("combobox", { name: "Show" }).isVisible()), "phone: \"Filter\" shows them");
await stateBox.selectOption("Kano");
await sup.getByRole("button", { name: "Find" }).click();
await sup.waitForURL(/state=Kano/);
await sup.getByRole("list", { name: "Farmers" }).waitFor();
check((await sup.getByRole("button", { name: "Filter (1)" }).getAttribute("aria-expanded")) === "true", "phone: with a filter in use, the button says so and stays open");
const lines = async (who) => {
  const row = sup.getByRole("list", { name: "Farmers" }).getByRole("listitem").filter({ hasText: who });
  // Each line as shown: the phone block's children, with their words joined, and whether name and phone sit side by side.
  return row.evaluate((li) => {
    const box = [...li.querySelectorAll("a > span")].find((x) => getComputedStyle(x).display !== "none");
    const [first, ...rest] = [...box.children];
    const [name, phone] = [...first.children].map((x) => x.getBoundingClientRect().top);
    return [Math.abs(name - phone) < 8 ? [...first.children].map((x) => x.innerText).join(" ").trim() : "name and phone on 2 lines", ...rest.map((x) => x.innerText.trim())];
  });
};
const lami = await lines("Late Lami");
check(lami.length === 3 && /Late Lami/.test(lami[0]) && /0803 ••• \d{4}/.test(lami[0]) && lami[1] === "1 animal · seen yesterday" && lami[2] === "1 late job", "phone: 3 short lines: name and phone, animals and last seen, late jobs", lami);
check((await sup.getByText("1 late job").evaluate((el) => getComputedStyle(el).color)) === "rgb(200, 16, 46)", "…late jobs in red");
await list(sup, "?state=Oyo");
const chidiLines = await lines("Chidi Rabbits");
check(chidiLines.length === 2, "phone: no late jobs, no third line", chidiLines);
await shot(sup, "admin-phone-farmers-filter");

// ---- 25 at a time, with Next and Back ----
const have = Number((await db.query(`SELECT count(*) n FROM "User"`)).rows[0].n);
for (let i = have; i < 30; i++) {
  // Joined long ago, so they are on the last page and not in the screenshots.
  const filler = await makeFarmer(db, `+23490${String(Date.now() % 1e4).padStart(4, "0")}${String(i).padStart(4, "0")}`);
  await db.query(`UPDATE "User" SET "createdAt"=now() - interval '300 days' WHERE id=$1`, [filler.userId]);
}
await list(lap);
const firstPage = await lap.getByRole("list", { name: "Farmers" }).getByRole("listitem").count();
check(firstPage === 25 && (await lap.getByRole("link", { name: "Back" }).count()) === 0, "25 farmers at a time; no Back on the first page", firstPage);
await lap.getByRole("link", { name: "Next" }).click();
await lap.waitForURL(/page=2/);
await lap.getByRole("list", { name: "Farmers" }).waitFor();
check((await lap.getByRole("link", { name: "Back" }).count()) === 1 && /page 2 of/.test(await lap.locator("main").innerText()), "Next goes to page 2, which has Back");

const finds = async (q, who) => (await list(lap, `?q=${encodeURIComponent(q)}`)).includes(who);
check(await finds("ngozi", "Ngozi Okafor"), "search: name, any case");
check((await finds(local(ngoziE164), "Ngozi Okafor")) && (await finds(ngoziE164, "Ngozi Okafor")) && (await finds(ngoziE164.slice(-6), "Ngozi Okafor")), "search: phone, as 0803…, +234… or a piece of it");
check(await finds("GBENGA.FARM@", "Gbenga Google"), "search: email");
check(await finds("fluffy", "Chidi Rabbits"), "search: animal name");
let f = await list(lap, "?state=Enugu");
check(f.includes("Ngozi Okafor") && !f.includes("Chidi"), "filter: state");
f = await list(lap, "?type=RABBIT");
check(f.includes("Chidi Rabbits") && !f.includes("Ngozi"), "filter: animal type");
f = await list(lap, "?status=inactive");
check(f.includes("Chidi Rabbits") && !f.includes("Late Lami") && !f.includes("Ngozi"), "filter: not active for 14 days");

// ---- A farmer's page ----
await farmerPage(lap, ngozi.id);
let page = await textOf(lap);
check(page.includes(local(ngoziE164)) && page.includes("Enugu") && page.includes("Ugo"), "farmer's page: the whole phone number, state, animals");
check(page.includes("Forgot PIN code") && !page.includes("864209") && !/pinHash|\$2[aby]\$|\$argon/.test(page), "never a code or a PIN: an SMS shows only what it was for");
check((await audits("viewed_farmer", ngozi.id)).length === 1, "opening a farmer's page is in the History");
check((await audits("viewed_farmer", ngozi.id))[0].farmerLabel === `Ngozi Okafor (0803 ••• ${ngoziE164.slice(-4)})`, "…with the masked number only", (await audits("viewed_farmer", ngozi.id))[0]);

// ---- Unlock ----
await db.query(`UPDATE "User" SET "lockedUntil"=now() + interval '10 minutes', "failedPinAttempts"=2 WHERE id=$1`, [ngozi.id]);
await db.query(`INSERT INTO "RateLimit" (key, "windowStart", count) VALUES ($1, date_trunc('hour', now()), 9) ON CONFLICT DO NOTHING`, [`login-fail:phone:${ngoziE164}`]);
{
  const ctx = await newContext(b, PHONE, { ip: `10.61.2.${++ip}` });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill("#phone", ngoziPhone);
  await p.fill("#pin", "1357");
  await p.getByRole("button", { name: /log in/i }).click();
  // The lock, or the wrong tries counted for her number: either way she is kept out.
  await p.getByText(/Too many/).first().waitFor();
  check(new URL(p.url()).pathname === "/login", "locked: the farmer cannot log in");
  await farmerPage(lap, ngozi.id);
  await lap.getByRole("link", { name: "Unlock PIN" }).click();
  const panel = await lap.getByRole("region", { name: "Unlock their PIN?" }).innerText();
  check(/What will happen/.test(panel) && /Forgot PIN/.test(panel) && /never makes, shows or sends a PIN/.test(panel), "Unlock says what will happen first", panel.replace(/\n+/g, " | "));
  await lap.getByRole("button", { name: "Unlock PIN" }).click();
  await lap.getByText("Unlocked.").waitFor();
  const u = await userRow(ngozi.id);
  const tries = Number((await db.query(`SELECT count(*) n FROM "RateLimit" WHERE key=$1`, [`login-fail:phone:${ngoziE164}`])).rows[0].n);
  check(!u.lockedUntil && u.failedPinAttempts === 0 && tries === 0 && (await audits("unlocked_pin", ngozi.id)).length === 1, "unlocked: lock and wrong tries cleared, in the History");
  check((await audits("viewed_farmer", ngozi.id)).length === 2, "coming back after an action is not another opening", (await audits("viewed_farmer", ngozi.id)).length);
  await logIn(p, ngoziPhone, "1357");
  check(p.url().endsWith("/today"), "…and she logs in with her own PIN");
  await ctx.close();
}

// ---- Log out phones ----
const phonesCtx = [];
for (let i = 0; i < 2; i++) {
  const ctx = await newContext(b, PHONE, { ip: `10.61.3.${++ip}` });
  const p = await ctx.newPage();
  await logIn(p, ngoziPhone, "1357");
  phonesCtx.push({ ctx, p });
}
const before = await sessions(ngozi.id);
await farmerPage(lap, ngozi.id);
await lap.getByRole("link", { name: /Log out phones/ }).click();
const outPanel = await lap.getByRole("region", { name: "Log out every phone?" }).innerText();
check(outPanel.includes(`Ends all ${before} logins`) && /animals, records and settings stay/.test(outPanel), "Log out says what will happen first", outPanel.replace(/\n+/g, " | "));
await lap.getByRole("button", { name: /Log out \d+ logins/ }).click();
await lap.getByText("Logged out on every phone.").waitFor();
await phonesCtx[0].p.goto(`${BASE}/today`);
await phonesCtx[0].p.waitForURL("**/login**");
check((await sessions(ngozi.id)) === 0 && (await audits("logged_out_phones", ngozi.id))[0]?.details === `${before} logins ended`, "logged out: every login ended, her phone is at the login page, in the History");
for (const { ctx } of phonesCtx) await ctx.close();

// ---- Block ----
{
  const ctx = await newContext(b, PHONE, { ip: `10.61.4.${++ip}` });
  const p = await ctx.newPage();
  await logIn(p, ngoziPhone, "1357");
  await farmerPage(lap, ngozi.id);
  await lap.getByRole("link", { name: "Block" }).click();
  const panel = lap.getByRole("region", { name: "Block this farmer?" });
  const said = await panel.innerText();
  check(/Logs them out everywhere/.test(said) && /cannot log in again/.test(said) && /No reminders/.test(said) && /unblock at any time/.test(said), "Block says what will happen first", said.replace(/\n+/g, " | "));
  check((await panel.locator("textarea[name=reason]").getAttribute("required")) !== null, "Block asks for a reason");
  await panel.locator("textarea[name=reason]").evaluate((el) => el.removeAttribute("required"));
  await panel.getByRole("button", { name: "Block" }).click();
  await lap.getByText("Please write why").waitFor();
  check(!(await userRow(ngozi.id)).blockedAt, "no reason: refused on the server too, nothing blocked");
  await sup.goto(`${BASE}/admin/farmers/${ngozi.id}?confirm=block`);
  await sup.getByRole("region", { name: "Block this farmer?" }).waitFor();
  await shot(sup, "admin-phone-block");
  await lap.getByRole("region", { name: "Block this farmer?" }).locator("textarea[name=reason]").fill("Sending spam to other farmers");
  await lap.getByRole("button", { name: "Block" }).click();
  await lap.getByText("Blocked. They are logged out").waitFor();
  const u = await userRow(ngozi.id);
  check(u.blockedAt && u.blockedReason === "Sending spam to other farmers" && (await sessions(ngozi.id)) === 0, "blocked: reason saved, logged out everywhere");
  check((await audits("blocked", ngozi.id))[0]?.details?.startsWith("Sending spam to other farmers"), "…and the reason is in the History");
  await p.goto(`${BASE}/today`);
  await p.waitForURL("**/login**");
  await p.fill("#phone", ngoziPhone);
  await p.fill("#pin", "0000");
  await p.getByRole("button", { name: /log in/i }).click();
  await p.getByText("Phone number or PIN is not correct.").waitFor();
  check(!/blocked/i.test(await p.locator("main").innerText()), "a wrong PIN does not say the number is blocked");
  await db.query(`DELETE FROM "RateLimit" WHERE key LIKE 'login-fail:%'`);
  await p.fill("#pin", "1357");
  await p.getByRole("button", { name: /log in/i }).click();
  await p.getByText(/This account is blocked/).waitFor();
  check(new URL(p.url()).pathname === "/login" && (await sessions(ngozi.id)) === 0, "blocked, right PIN: \"This account is blocked\", not logged in");

  // Forgot PIN: treated like a number without an account (no code is sent). Her sign-up code was
  // a moment ago in this test, so it is moved back past the wait between codes.
  await db.query(`UPDATE "PhoneVerification" SET "createdAt"="createdAt" - interval '10 minutes' WHERE phone=$1`, [ngoziE164]);
  const codesBefore = (await (await fetch(`${VERIFYNOW}/_sent`)).json()).filter((x) => x.phone === ngoziE164).length;
  await p.goto(`${BASE}/forgot-pin`);
  await p.locator("#phone").waitFor();
  await p.fill("#phone", ngoziPhone);
  await p.fill("#pin", "2468");
  await p.fill("#pinAgain", "2468");
  await p.getByRole("button", { name: "Send code" }).click();
  await p.locator("#code").waitFor();
  const codesAfter = (await (await fetch(`${VERIFYNOW}/_sent`)).json()).filter((x) => x.phone === ngoziE164).length;
  check(codesAfter === codesBefore, "blocked: Forgot PIN sends no code (and looks the same as for any number)", { codesBefore, codesAfter });
  await ctx.close();
}
{
  // Google: refused too.
  await db.query(`UPDATE "User" SET "blockedAt"=now(), "blockedReason"='test' WHERE id=$1`, [googleOnly.userId]);
  const ctx = await newContext(b, PHONE, { ip: `10.61.5.${++ip}` });
  const p = await ctx.newPage();
  const had = await sessions(googleOnly.userId);
  await googleSignIn(p, { sub: googleOnly.sub, email: "gbenga.farm@gmail.test" });
  await p.getByText(/This account is blocked/).waitFor();
  check((await sessions(googleOnly.userId)) === had && new URL(p.url()).pathname === "/login", "blocked: Google log-in refused with the same message, no new login");
  await ctx.close();
  // The daily SMS: none for a blocked farmer.
  await db.query(`UPDATE "User" SET "blockedAt"=now(), "blockedReason"='test' WHERE id=$1`, [smsFan.userId]);
  await runCron(BASE, "send-reminders");
  const sms = Number((await db.query(`SELECT count(*) n FROM "SmsLog" WHERE "userId"=$1`, [smsFan.userId])).rows[0].n);
  check(sms === 0, "blocked: no reminder SMS", sms);
}

// ---- Unblock ----
await farmerPage(lap, ngozi.id);
await lap.getByRole("link", { name: "Unblock" }).click();
check(/log in again/.test(await lap.getByRole("region", { name: "Unblock this farmer?" }).innerText()), "Unblock says what will happen first");
await lap.getByRole("button", { name: "Unblock" }).click();
await lap.getByText("Unblocked.").waitFor();
{
  const ctx = await newContext(b, PHONE, { ip: `10.61.6.${++ip}` });
  const p = await ctx.newPage();
  await logIn(p, ngoziPhone, "1357");
  check(p.url().endsWith("/today") && (await audits("unblocked", ngozi.id)).length === 1, "unblocked: she logs in again; in the History");
  await ctx.close();
}

// ---- Delete: support cannot ----
await farmerPage(sup, ngozi.id);
page = await textOf(sup);
check(!(await sup.getByRole("link", { name: "Delete account" }).count()) && page.includes("Only an owner can delete an account."), "support: no Delete, and it says only an owner can");
await shot(sup, "admin-phone-farmer");
// The server refuses support even when the delete form is sent straight to it.
await farmerPage(lap, ngozi.id, "?confirm=delete");
const form = lap.locator("form").filter({ has: lap.locator("input[name=typed]") });
const actionField = await form.locator("input[name^='$ACTION_ID_']").getAttribute("name");
const forged = await sup.request.post(`${BASE}/admin/farmers/${ngozi.id}`, {
  multipart: { [actionField]: "", farmerId: ngozi.id, asked: "forged", typed: "DELETE" },
  maxRedirects: 0,
});
check(!!(await userRow(ngozi.id)) && (await audits("refused_delete", ngozi.id))[0]?.staffEmail === SUPPORT.email, "support sending the delete straight to the server: refused, nothing deleted, in the History", forged.status());

// ---- Delete: owner, signing in again, typing DELETE ----
await db.query(`UPDATE "AdminSession" SET "reauthAt"=now() - interval '10 minutes' WHERE "staffId"=(SELECT id FROM "Staff" WHERE email=$1)`, [OWNER.email]);
await farmerPage(lap, ngozi.id, "?confirm=delete");
const delPanel = lap.getByRole("region", { name: "Delete this account?" });
const delText = await delPanel.innerText();
check(/cannot be undone/.test(delText) && /1 animal,/.test(delText) && /sign in again with Google first/i.test(delText) && !(await delPanel.locator("input[name=typed]").count()), "Delete says what goes, and asks to sign in again first", delText.replace(/\n+/g, " | "));
await delPanel.getByRole("link", { name: "Sign in again with Google" }).click();
await lap.waitForURL(`${GOOGLE}/**`);
await lap.fill("#g-sub", OWNER.sub);
await lap.fill("#g-email", OWNER.email);
await lap.click("#g-continue");
await lap.waitForURL((u) => u.pathname === `/admin/farmers/${ngozi.id}` && u.search.includes("confirm=delete"));
await lap.getByRole("region", { name: "Delete this account?" }).locator("input[name=typed]").waitFor();
await lap.getByLabel(/How did they ask/).fill("WhatsApp message today");
await lap.getByLabel("Type DELETE to confirm").fill("delete");
await lap.getByRole("button", { name: "Delete for ever" }).click();
await lap.getByText("Type DELETE in capital letters").waitFor();
check(!!(await userRow(ngozi.id)), "\"delete\" in small letters: nothing deleted");
await shot(lap, "admin-laptop-delete");
await lap.getByLabel(/How did they ask/).fill("WhatsApp message today");
await lap.getByLabel("Type DELETE to confirm").fill("DELETE");
await lap.getByRole("button", { name: "Delete for ever" }).click();
await lap.waitForURL("**/admin/farmers?done=deleted");
const gone = !(await userRow(ngozi.id));
const smsLeft = Number((await db.query(`SELECT count(*) n FROM "SmsLog" WHERE phone=$1`, [ngoziE164])).rows[0].n);
const deleted = (await audits("deleted_account", ngozi.id))[0];
check(gone && smsLeft === 0, "deleted: the account, everything in it and the SMS records for the number");
check(deleted?.details?.includes("WhatsApp message today") && deleted.farmerLabel.includes("•••"), "…in the History with how they asked, and the masked number only", deleted);
const leak = Number((await db.query(`SELECT count(*) n FROM "AdminAudit" WHERE "farmerLabel" LIKE $1 OR details LIKE $1`, [`%${ngoziE164.slice(4)}%`])).rows[0].n);
check(leak === 0, "the History never holds a whole phone number");
await lap.goto(`${BASE}/admin/farmers/${ngozi.id}`);
await lap.getByText("Page not found").waitFor();
check(true, "the deleted farmer's page: not found");

// ---- History lists them ----
await lap.goto(`${BASE}/admin/history`);
const hist = await lap.getByRole("list", { name: "History" }).innerText();
check(["Opened a farmer's page", "Unlocked a PIN", "Logged out a farmer's phones", "Blocked a farmer", "Unblocked a farmer", "Deleted an account", "Tried to delete an account (not allowed)"].every((t) => hist.includes(t)), "History shows every action in plain words");

// ---- Screenshots ----
await farmerPage(lap, late.userId);
await shot(lap, "admin-laptop-farmer");
await list(sup);
await shot(sup, "admin-phone-farmers");

// Leave no admin logins behind for the suites that run after this one.
await db.query(`DELETE FROM "Staff" WHERE email = ANY($1)`, [[OWNER.email, SUPPORT.email]]);

await b.close();
await db.end();
done();
