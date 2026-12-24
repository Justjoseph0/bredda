// Shared helpers for the end-to-end suites. Run the suites with `npm run test:e2e`, which starts a
// fresh local test database (PGlite) and the app, and points everything at them. A suite run on
// its own refuses to start unless E2E_DATABASE_URL is a database on this computer.
import { devices } from "playwright";
import { createECDH, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import pg from "pg";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const BASE = "http://localhost:3918";
/** The same app with its clock a week ahead (landing page "today" test). */
export const WEEK_AHEAD = "http://localhost:3920";
/** The same app on the next Monday and the next Sunday (daily reminder jobs). */
export const MONDAY = "http://localhost:3922";
export const SUNDAY = "http://localhost:3921";
export const MONDAY_DAYS = Number(process.env.E2E_MONDAY_DAYS ?? 0);
export const SUNDAY_DAYS = Number(process.env.E2E_SUNDAY_DAYS ?? 0);
/** Fake push service: records phone reminders instead of sending them. */
export const PUSH = "https://127.0.0.1:4998";
export const CRON_SECRET = process.env.E2E_CRON_SECRET ?? "";
/** Fake Termii: records reminder SMS instead of sending them (SMS mode only). */
export const TERMII = "http://localhost:4999";
/** Fake VerifyNow: makes and checks sign-up and Forgot PIN codes (SMS mode only). */
export const VERIFYNOW = "http://127.0.0.1:4997";
/** Fake Google: its sign-in page is a form where the test says which Google account to be. */
export const GOOGLE = "http://127.0.0.1:4996";
export const INVITE_CODE = "FARM2027";
export const SUPPORT_WHATSAPP = "0809 123 4567";
export const MODE = process.env.E2E_MODE ?? "invite";
export const SERVER_LOG = process.env.E2E_SERVER_LOG;
/** Screenshots and other output, not in git. */
export const OUT = fileURLToPath(new URL("./.output/", import.meta.url));
mkdirSync(OUT, { recursive: true });

const DB_URL = process.env.E2E_DATABASE_URL ?? "";
if (!/^postgres(ql)?:\/\/[^@/]+@(127\.0\.0\.1|localhost):\d+\//.test(DB_URL)) {
  console.error("E2E_DATABASE_URL must be a local test database. Run the suites with `npm run test:e2e`.");
  process.exit(2);
}

export const PIXEL_7 = devices["Pixel 7"];
export const SMALL_PHONE = { ...devices["Pixel 7"], viewport: { width: 360, height: 640 }, screen: { width: 360, height: 640 }, deviceScaleFactor: 2 };
export const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

/** PASS / FAIL lines; `done()` prints the total and sets the exit code. */
export function suite() {
  let failures = 0;
  const check = (ok, label, got) => {
    if (!ok) failures++;
    const detail = got === undefined ? "" : ` — ${typeof got === "string" ? got : JSON.stringify(got)}`;
    console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail}`);
    return ok;
  };
  return {
    check,
    fail: (label, got) => check(false, label, got),
    get failures() {
      return failures;
    },
    done() {
      console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
      process.exitCode = failures ? 1 : 0;
    },
  };
}

export async function connectDb() {
  const db = new pg.Client({ connectionString: DB_URL });
  await db.connect();
  return db;
}

// ---- Dates: the app works in Nigerian time ----
const DAY = 864e5;
export const lagosToday = (offsetDays = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(Date.now() + offsetDays * DAY),
  );
export const TODAY = lagosToday();
export const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
/**
 * Several suites were written on 21 Dec 2026 with real dates in them. D("2026-11-30") is the date
 * as far from today as 30 Nov was from 21 Dec, so the suites check the same thing on any day.
 */
export const D = (iso) => addDays(TODAY, daysBetween("2026-12-21", iso));
const utc = (iso) => new Date(`${iso}T00:00:00Z`);
/** "22 Aug 2026" */
export const dayMonthYear = (iso) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(utc(iso));
/** "Tue 12 Jan 2027" */
export const weekdayDate = (iso) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .format(utc(iso))
    .replace(",", "");
/** "12 JAN" as on the ear tag */
export const tagDate = (iso) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(utc(iso)).toUpperCase();

// ---- Farmers ----
const stamp = String(Date.now()).slice(-4);
/** A Nigerian number for this run: 0803 <three digits> <four digits>. */
export const phone = (three) => `0803 ${three} ${stamp}`;
export const e164 = (three) => `+234803${three}${stamp}`;

/**
 * A browser context for a phone. The install guide is marked as not due (it would cover the page
 * after the first animal), unless `installGuide` is set; the same for the phone reminder screen
 * and `pushPrompt`. `ip` keeps rate limits apart per suite.
 */
export async function newContext(browser, opts = {}, { installGuide = false, pushPrompt = false, ip } = {}) {
  const ctx = await browser.newContext({
    ...PIXEL_7,
    ...opts,
    extraHTTPHeaders: { ...(opts.extraHTTPHeaders ?? {}), ...(ip ? { "x-forwarded-for": ip } : {}) },
  });
  if (!installGuide) {
    await ctx.addInitScript(() => {
      if (!localStorage.getItem("bredda-install")) localStorage.setItem("bredda-install", JSON.stringify({ later: 3, nextAt: 0 }));
    });
  }
  if (!pushPrompt) {
    await ctx.addInitScript(() => {
      if (!localStorage.getItem("bredda-push")) localStorage.setItem("bredda-push", JSON.stringify({ later: 3, todayShown: true, wasOn: false }));
    });
  }
  return ctx;
}

/** The latest code the fake VerifyNow made for this number (SMS mode). */
export async function lastCode(e164Number) {
  const sent = await (await fetch(`${VERIFYNOW}/_sent`)).json();
  return sent.filter((x) => x.phone === e164Number).at(-1)?.code;
}

/** Signs a new farmer up and waits for Today. Works in invite mode and in SMS mode. */
export async function signUp(page, phoneNumber, pin) {
  await page.goto(`${BASE}/signup`);
  await page.locator("#phone").waitFor();
  await page.fill("#phone", phoneNumber);
  await page.fill("#pin", pin);
  await page.fill("#pinAgain", pin);
  if (await page.locator("#invite").count()) await page.fill("#invite", INVITE_CODE);
  await page.getByRole("button", { name: "Create account" }).click();
  await Promise.race([page.waitForURL("**/today"), page.locator("#code").waitFor()]);
  if (!page.url().endsWith("/today")) {
    const digits = phoneNumber.replace(/\D/g, "").replace(/^0/, "234");
    // The 6th number sends the code by itself.
    await page.fill("#code", await lastCode(`+${digits}`));
    await page.waitForURL("**/today");
  }
}

export async function logIn(page, phoneNumber, pin) {
  await page.goto(`${BASE}/login`);
  await page.fill("#phone", phoneNumber);
  await page.fill("#pin", pin);
  await page.getByRole("button", { name: /log in/i }).click();
  await page.waitForURL("**/today");
}

/** Adds an animal through the form and returns its id. */
export async function addAnimal(page, db, { name, tag, type = "PIG", sex = "FEMALE", years = "3" }) {
  await page.goto(`${BASE}/animals/new`);
  await page.check(`input[name=type][value=${type}]`, { force: true });
  await page.check(`input[name=sex][value=${sex}]`, { force: true });
  if (name) await page.fill("#name", name);
  if (tag) await page.fill("#tagNumber", tag);
  await page.check("input[name=ageMode][value=age]", { force: true });
  await page.fill("#ageYears", years);
  await page.click("button[type=submit]");
  await skipAboutYou(page);
  // A new female opens on her own page; a male goes back to the list.
  await page.waitForURL(sex === "FEMALE" ? /\/animals\/(?!new)[^/]+$/ : `${BASE}/animals`);
  const r = await db.query(`SELECT id FROM "Animal" WHERE ${name ? "name" : '"tagNumber"'}=$1 ORDER BY "createdAt" DESC LIMIT 1`, [name ?? tag]);
  return r.rows[0].id;
}

/**
 * Records an event from the animal's page ("Crossed", "In heat", ...), on `date` if given.
 * While she is not crossed, "Crossed" is the question at the top ("Pick a date"); anything else
 * is under "Something else happened".
 */
export async function logEvent(page, id, label, date) {
  if (label === "Served") label = "Crossed";
  await page.goto(`${BASE}/animals/${id}`);
  await page.waitForLoadState("networkidle");
  const pick = page.getByRole("button", { name: "Pick a date" });
  if (label === "Crossed" && (await pick.count())) {
    await pick.click();
    await page.fill(`#cross-date-${id}`, date ?? TODAY);
  } else {
    await page.locator("summary", { hasText: "Something else happened" }).click();
    await page.getByRole("button", { name: label, exact: true }).click();
    if (date) await page.fill(`#date-${id}`, date);
  }
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Saved" }).waitFor();
}

/** Moves an animal's events and reminders back in time, as if recorded earlier. */
export async function shiftBack(db, id, days) {
  await db.query(`UPDATE "BreedingEvent" SET date = date - $2::int WHERE "animalId"=$1`, [id, days]);
  await db.query(`UPDATE "Reminder" SET "dueDate" = "dueDate" - $2::int WHERE "animalId"=$1`, [id, days]);
}

// ---- Phone reminders ----
const b64u = (buf) => Buffer.from(buf).toString("base64url");

/** Keys for a pretend phone: what a browser makes when it signs up for push. */
export function phoneKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return { ecdh, auth, p256dh: b64u(ecdh.getPublicKey()), authB64: b64u(auth) };
}

/** Opens a message the fake push service recorded, as the phone would (RFC 8291, aes128gcm). */
export function openPush(keys, bodyBase64) {
  const body = Buffer.from(bodyBase64, "base64");
  const salt = body.subarray(0, 16);
  const idLen = body[20];
  const serverPublic = body.subarray(21, 21 + idLen);
  const ciphertext = body.subarray(21 + idLen);
  const secret = keys.ecdh.computeSecret(serverPublic);
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), keys.ecdh.getPublicKey(), serverPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", secret, keys.auth, info, 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const plain = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
  const end = plain.lastIndexOf(2);
  return JSON.parse(plain.subarray(0, end).toString("utf8"));
}

/** What the fake push service got, oldest first. */
export async function pushMessages() {
  return (await fetch(`${PUSH}/messages`)).json();
}

/** Calls a daily job the way Vercel Cron does. */
export async function runCron(base, path, secret = CRON_SECRET) {
  const res = await fetch(`${base}/api/cron/${path}`, { headers: secret ? { authorization: `Bearer ${secret}` } : {} });
  return { status: res.status, body: await res.json().catch(() => null) };
}

// ---- Farmers, animals and jobs made straight in the test database (for the daily jobs) ----
const id = (prefix) => `e2e_${prefix}_${randomBytes(6).toString("hex")}`;

/** A farmer with a login that is still valid (or `expired`). Returns their ids. */
export async function makeFarmer(db, phoneE164, { sms = false, expired = false } = {}) {
  const userId = id("user");
  const sessionId = id("session");
  await db.query(
    `INSERT INTO "User" (id, phone, "pinHash", "reminderSmsEnabled", "updatedAt") VALUES ($1, $2, 'x', $3, now())`,
    [userId, phoneE164, sms],
  );
  await db.query(
    `INSERT INTO "Session" (id, "tokenHash", "userId", "expiresAt") VALUES ($1, $2, $3, now() + ($4 || ' days')::interval)`,
    [sessionId, id("token"), userId, expired ? "-1" : "300"],
  );
  return { userId, sessionId };
}

/** A female animal. `name` or `tag` (or both). */
export async function makeAnimal(db, userId, { name = null, tag = null, type = "PIG" } = {}) {
  const animalId = id("animal");
  await db.query(
    `INSERT INTO "Animal" (id, "userId", name, "tagNumber", type, sex, "dateOfBirth", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, 'FEMALE', '2023-01-01', now())`,
    [animalId, userId, name, tag, type],
  );
  return animalId;
}

/** A job (reminder). `due` is YYYY-MM-DD. */
export async function makeJob(db, animalId, type, due, { status = "PENDING", snoozedUntil = null } = {}) {
  const reminderId = id("job");
  await db.query(
    `INSERT INTO "Reminder" (id, "animalId", type, "dueDate", status, "snoozedUntil", "completedAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())`,
    [reminderId, animalId, type, due, status, snoozedUntil, status === "DONE" ? new Date() : null],
  );
  return reminderId;
}

export async function makeEvent(db, animalId, type, date) {
  await db.query(`INSERT INTO "BreedingEvent" (id, "animalId", type, date) VALUES ($1, $2, $3, $4)`, [id("event"), animalId, type, date]);
}

/** A pretend phone signed up for reminders in this login. `kind`: push (works), gone (410) or fail (500). */
export async function makePhone(db, { userId, sessionId }, kind = "push") {
  const keys = phoneKeys();
  const endpoint = `${PUSH}/${kind}/${randomBytes(8).toString("hex")}`;
  const phoneId = id("phone");
  await db.query(
    `INSERT INTO "PushSubscription" (id, "userId", "sessionId", endpoint, p256dh, auth) VALUES ($1, $2, $3, $4, $5, $6)`,
    [phoneId, userId, sessionId, endpoint, keys.p256dh, keys.authB64],
  );
  return { phoneId, endpoint, path: new URL(endpoint).pathname, keys };
}

/**
 * Taps "Continue with Google" on the page that is open (or opens /login first), chooses the Google
 * account on the fake Google page, and waits until the app has taken the farmer back.
 */
export async function googleSignIn(page, { sub, email, verified = true, cancel = false, from = `${BASE}/login` }) {
  if (!page.url().startsWith(from)) await page.goto(from);
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await page.waitForURL(`${GOOGLE}/**`);
  await page.fill("#g-sub", sub);
  await page.fill("#g-email", email);
  await page.selectOption("#g-verified", String(verified));
  await page.click(cancel ? "#g-cancel" : "#g-continue");
  await page.waitForURL((u) => u.origin === new URL(BASE).origin && !u.pathname.startsWith("/api/"));
  await page.waitForLoadState("networkidle");
}

/** Admin sign-in through the fake Google, the way staff do it (there is no admin login page). */
export async function adminSignIn(page, { sub, email, verified = true }, path = "/api/admin/google/start") {
  await page.goto(`${BASE}${path}`);
  await page.waitForURL(`${GOOGLE}/**`);
  await page.fill("#g-sub", sub);
  await page.fill("#g-email", email);
  await page.selectOption("#g-verified", String(verified));
  await page.click("#g-continue");
  await page.waitForURL((u) => u.origin === new URL(BASE).origin && !u.pathname.startsWith("/api/"));
  await page.waitForLoadState("networkidle");
}

/**
 * After a farmer's first animal, "About you" is asked once. Waits until the animal is saved, then
 * taps Skip if the question is showing. Call it right after tapping Save on a new animal.
 */
export async function skipAboutYou(page) {
  await page.waitForURL((u) => !u.pathname.endsWith("/animals/new"));
  if (new URL(page.url()).pathname === "/about-you") {
    await page.getByRole("button", { name: "Skip" }).click();
    await page.waitForURL((u) => u.pathname !== "/about-you");
  }
}
