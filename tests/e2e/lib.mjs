// Shared helpers for the end-to-end suites. Run the suites with `npm run test:e2e`, which starts a
// fresh local test database (PGlite) and the app, and points everything at them. A suite run on
// its own refuses to start unless E2E_DATABASE_URL is a database on this computer.
import { devices } from "playwright";
import pg from "pg";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const BASE = "http://localhost:3918";
/** The same app with its clock a week ahead (landing page "today" test). */
export const WEEK_AHEAD = "http://localhost:3920";
/** Fake Termii: records SMS instead of sending them (SMS mode only). */
export const TERMII = "http://localhost:4999";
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
 * after the first animal), unless `installGuide` is set. `ip` keeps rate limits apart per suite.
 */
export async function newContext(browser, opts = {}, { installGuide = false, ip } = {}) {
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
  return ctx;
}

/** The latest SMS the fake Termii got for this number (SMS mode). */
export async function lastCode(e164Number) {
  const msgs = await (await fetch(`${TERMII}/messages`)).json();
  const m = msgs.filter((x) => `+${x.to}` === e164Number).at(-1);
  return m?.sms.match(/\b(\d{6})\b/)?.[1];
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
    await page.fill("#code", await lastCode(`+${digits}`));
    await page.getByRole("button", { name: "Create account" }).click();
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
  await page.waitForURL(`${BASE}/animals`);
  const r = await db.query(`SELECT id FROM "Animal" WHERE ${name ? "name" : '"tagNumber"'}=$1 ORDER BY "createdAt" DESC LIMIT 1`, [name ?? tag]);
  return r.rows[0].id;
}

/** Records an event from the animal's page ("Served", "In heat", ...), on `date` if given. */
export async function logEvent(page, id, label, date) {
  await page.goto(`${BASE}/animals/${id}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: label, exact: true }).click();
  if (date) await page.fill(`#date-${id}`, date);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Saved" }).waitFor();
}

/** Moves an animal's events and reminders back in time, as if recorded earlier. */
export async function shiftBack(db, id, days) {
  await db.query(`UPDATE "BreedingEvent" SET date = date - $2::int WHERE "animalId"=$1`, [id, days]);
  await db.query(`UPDATE "Reminder" SET "dueDate" = "dueDate" - $2::int WHERE "animalId"=$1`, [id, days]);
}
