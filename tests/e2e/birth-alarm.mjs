// The farmer's side of the birth alarm: the Settings switch (on by default), "Put birth date in my
// phone calendar" after a crossing (Android: Google Calendar and how to set 7am; iPhone: the
// calendar file), the file itself, and "Delete old dates" when the birth date changes. The urgent
// messages themselves are in push.mjs (section 9). Fake farmers only.
import { chromium } from "playwright";
import { copyFileSync, mkdirSync } from "node:fs";
import { BASE, OUT, SMALL_PHONE, TODAY, addAnimal, addDays, connectDb, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const SHOTS = new URL("../../photo-options/shots/", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
async function shot(page, name, full = false) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
  copyFileSync(`${OUT}/${name}.png`, `${SHOTS}/${name}.png`);
}
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const dayMonth = (iso) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const calendars = async (animalId) => (await db.query(`SELECT to_char("readyDate",'YYYY-MM-DD') r, to_char("birthDate",'YYYY-MM-DD') b, "clearedAt" c FROM "BirthCalendar" WHERE "animalId"=$1 ORDER BY "addedAt"`, [animalId])).rows;

// ---- Android phone: Settings, then a crossing ----
const ctx = await newContext(b, SMALL_PHONE, { ip: "10.61.0.1" });
const p = await ctx.newPage();
p.setDefaultTimeout(15000);
const number = phone("561");
await signUp(p, number, "2468");
const userId = (await db.query(`SELECT id FROM "User" WHERE phone=$1`, [`+234${number.replace(/\D/g, "").slice(1)}`])).rows[0].id;

await p.goto(`${BASE}/settings`);
const sw = p.getByRole("switch", { name: "Birth alarm" });
check((await sw.getAttribute("aria-checked")) === "true", "Settings: Birth alarm is on by default");
check((await p.getByText(/7am, about 1pm and 6pm/).count()) === 1, "Settings: says when it rings");
const testAlarm = p.getByRole("button", { name: "Send me a test alarm" });
check(await testAlarm.isVisible(), "Settings: Send me a test alarm, under Birth alarm");
await testAlarm.click();
await p.getByText("Phone reminders are off on this phone. Turn them on first, above.").waitFor();
check(true, "test alarm on a phone without phone reminders: turn them on first");
await sw.scrollIntoViewIfNeeded();
await shot(p, "birth-alarm-settings");
await sw.click();
await p.getByText("Saved. The birth alarm is off.").waitFor();
check((await db.query(`SELECT "birthAlarm" FROM "User" WHERE id=$1`, [userId])).rows[0].birthAlarm === false, "Settings: turned off, saved");
check((await p.getByRole("button", { name: "Send me a test alarm" }).count()) === 0, "birth alarm off: no test alarm button");
await p.reload();
check((await p.getByRole("switch", { name: "Birth alarm" }).getAttribute("aria-checked")) === "false", "Settings: still off after reload");
await p.getByRole("switch", { name: "Birth alarm" }).click();
await p.getByText("Saved. The birth alarm is on.").waitFor();
check((await db.query(`SELECT "birthAlarm" FROM "User" WHERE id=$1`, [userId])).rows[0].birthAlarm === true, "Settings: on again");

// A new sow, crossed today: her page offers the calendar.
const joy = await addAnimal(p, db, { name: "Joy", tag: "J1" });
await p.goto(`${BASE}/animals/${joy}`);
await p.getByRole("button", { name: "Today", exact: true }).click();
await p.getByRole("status").filter({ hasText: "Saved" }).waitFor();
await p.waitForLoadState("networkidle");
const birth = addDays(TODAY, 114);
const ready = addDays(birth, -7);
const cal = p.getByRole("region", { name: "Phone calendar", exact: true });
await cal.waitFor();
check((await cal.getByRole("button", { name: "Put birth date in my phone calendar" }).count()) === 1, "after the crossing: Put birth date in my phone calendar");
check((await cal.innerText()).includes(`get ready on ${dayMonth(ready)}, birth on ${dayMonth(birth)}`), "it says both dates and the 7am alert", await cal.innerText());
await cal.scrollIntoViewIfNeeded();
await shot(p, "birth-calendar-android");
await cal.getByRole("button", { name: "Put birth date in my phone calendar" }).click();
const readyLink = cal.getByRole("link", { name: new RegExp(`Get ready · ${dayMonth(ready)}`) });
const birthLink = cal.getByRole("link", { name: new RegExp(`Birth · ${dayMonth(birth)}`) });
check((await readyLink.count()) === 1 && (await birthLink.count()) === 1, "Android: one Google Calendar link per date");
check((await cal.innerText()).includes("Your phone should remind you around 7am.") && !(await cal.innerText()).includes("At time of event"), "Android: one line, no steps", await cal.innerText());
check(!(await cal.getByRole("link", { name: "Download the calendar file" }).isVisible()), "Android: the file is tucked away");
await shot(p, "birth-calendar-android-open", true);
await cal.getByText("Use another calendar app").click();
check(await cal.getByRole("link", { name: "Download the calendar file" }).isVisible(), "Android: Use another calendar app shows the file");

// The Google link: noted, then Google Calendar's add page for that day at 7:00.
const g = await p.request.get(`${BASE}${await birthLink.getAttribute("href")}`, { maxRedirects: 0 });
const to = new URL(g.headers().location ?? "http://x");
check(g.status() === 303 && to.host === "calendar.google.com" && to.searchParams.get("dates") === `${birth.replaceAll("-", "")}T073000/${birth.replaceAll("-", "")}T080000` && to.searchParams.get("text") === "Joy is due to give birth today", "Google Calendar: the birth date at 7:30 (its usual alert 30 minutes before: about 7am), named", to.href);
check(JSON.stringify(await calendars(joy)) === JSON.stringify([{ r: ready, b: birth, c: null }]), "the dates are noted once", await calendars(joy));

// The calendar file.
const f = await p.request.get(`${BASE}/api/calendar/${joy}?to=ics`);
const ics = await f.text();
const lines = ics.split("\r\n");
check(f.headers()["content-type"].startsWith("text/calendar"), "the file is a calendar", f.headers()["content-type"]);
check(lines.filter((l) => l === "BEGIN:VEVENT").length === 2 && lines.filter((l) => l === "BEGIN:VALARM").length === 2, "two dates, each with an alert", lines.length);
check(lines.includes(`DTSTART:${ready.replaceAll("-", "")}T070000`) && lines.includes(`DTSTART:${birth.replaceAll("-", "")}T070000`), "at 7:00 on the phone's own clock (no time zone)", lines.filter((l) => l.startsWith("DTSTART")));
check(lines.filter((l) => l === "TRIGGER;RELATED=START:PT0M").length === 2, "alerts at 7:00");
check(lines.includes("SUMMARY:Get ready: Joy gives birth in 7 days") && lines.includes("SUMMARY:Joy is due to give birth today"), "named after her", lines.filter((l) => l.startsWith("SUMMARY")));
check(lines.every((l) => Buffer.byteLength(l) <= 75), "every line within the calendar format's limit");
check((await calendars(joy)).length === 1, "added again with the same dates: noted once");
await p.reload();
check((await p.getByRole("region", { name: "Phone calendar", exact: true }).innerText()).includes("Added to your phone calendar"), "her page: Added to your phone calendar");

// Someone else's animal: nothing.
const other = await newContext(b, SMALL_PHONE, { ip: "10.61.0.2" });
const op = await other.newPage();
await signUp(op, phone("562"), "1357");
const stolen = await op.request.get(`${BASE}/api/calendar/${joy}?to=ics`, { maxRedirects: 0 });
check(stolen.status() === 303 && !(await stolen.text()).includes("VCALENDAR"), "another farmer cannot get her dates", stolen.status());
await other.close();

// ---- The crossing date changes: delete the old dates ----
await db.query(`UPDATE "BreedingEvent" SET date = date - 3 WHERE "animalId"=$1 AND type='SERVED'`, [joy]);
await p.goto(`${BASE}/animals/${joy}`);
const old = p.getByRole("region", { name: "Old dates in your phone calendar" });
await old.waitFor();
check((await old.innerText()).includes(`Get ready ${dayMonth(ready)} · Birth ${dayMonth(birth)}`), "crossing date changed: her page lists the old dates to delete", await old.innerText());
check((await p.getByRole("region", { name: "Phone calendar", exact: true }).innerText()).includes(dayMonth(addDays(birth, -3))) && !(await p.getByRole("region", { name: "Phone calendar", exact: true }).innerText()).includes("Added to your phone calendar"), "and offers the new dates", await p.getByRole("region", { name: "Phone calendar", exact: true }).innerText());
await shot(p, "birth-calendar-old-dates");
await p.goto(`${BASE}/today`);
const oldToday = p.getByRole("region", { name: "Old dates in your phone calendar" });
await oldToday.waitFor();
check((await oldToday.innerText()).includes(`Joy: Get ready ${dayMonth(ready)}`), "Today: the old dates too, with her name", await oldToday.innerText());
await oldToday.scrollIntoViewIfNeeded();
await shot(p, "birth-calendar-old-dates-today");
await oldToday.getByRole("button", { name: "I deleted them" }).click();
await oldToday.waitFor({ state: "detached" });
check((await calendars(joy))[0].c !== null, "I deleted them: saved, the notice goes");
await p.goto(`${BASE}/animals/${joy}`);
check((await p.getByRole("region", { name: "Old dates in your phone calendar" }).count()) === 0, "her page: no notice after I deleted them");

// ---- Not pregnant: delete the dates ----
const rosa = await addAnimal(p, db, { name: "Rosa", tag: "R1" });
await p.goto(`${BASE}/animals/${rosa}`);
await p.getByRole("button", { name: "Yesterday", exact: true }).click();
await p.getByRole("status").filter({ hasText: "Saved" }).waitFor();
await p.request.get(`${BASE}/api/calendar/${rosa}?to=ics`);
await db.query(`INSERT INTO "BreedingEvent" (id, "animalId", type, date) VALUES ($1, $2, 'NOT_PREGNANT', $3)`, [`e2e_event_np_${Date.now()}`, rosa, TODAY]);
await p.goto(`${BASE}/animals/${rosa}`);
await p.getByRole("region", { name: "Old dates in your phone calendar" }).waitFor({ timeout: 10000 }).catch(() => {});
await p.waitForLoadState("networkidle");
check((await p.getByRole("region", { name: "Old dates in your phone calendar" }).count()) === 1, "not pregnant: told to delete her dates", { saved: await calendars(rosa), events: (await db.query(`SELECT type, date::text d FROM "BreedingEvent" WHERE "animalId"=$1`, [rosa])).rows });
check((await p.getByRole("region", { name: "Phone calendar", exact: true }).count()) === 0, "not pregnant: no calendar button");
await ctx.close();

// ---- iPhone: one tap, the calendar file ----
{
  const ictx = await newContext(b, { ...SMALL_PHONE, userAgent: IPHONE_UA, isMobile: true, hasTouch: true }, { ip: "10.61.0.3" });
  const ip = await ictx.newPage();
  await signUp(ip, phone("563"), "9753");
  const ada = await addAnimal(ip, db, { name: "Ada", tag: "A7" });
  await ip.goto(`${BASE}/animals/${ada}`);
  await ip.getByRole("button", { name: "Today", exact: true }).click();
  await ip.getByRole("status").filter({ hasText: "Saved" }).waitFor();
  const ical = ip.getByRole("region", { name: "Phone calendar", exact: true });
  await ical.waitFor();
  const link = ical.getByRole("link", { name: "Put birth date in my phone calendar" });
  check((await link.count()) === 1 && (await link.getAttribute("href")) === `/api/calendar/${ada}?to=ics`, "iPhone: one tap, the calendar file", await link.getAttribute("href"));
  check((await ical.getByText("Google Calendar").count()) === 0, "iPhone: no Google steps");
  await ical.scrollIntoViewIfNeeded();
  await shot(ip, "birth-calendar-iphone");
  await ictx.close();
}

await b.close();
await db.end();
done();
