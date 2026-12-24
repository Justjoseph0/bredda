// Heat and pregnancy checks: the Yes / No / Not sure answers and Undo, on Today and on her page,
// checking the database after each step. Dates are counted from today (see D in lib.mjs).
import { chromium } from "playwright";
import { BASE, OUT, D, connectDb, logEvent, newContext, phone, signUp, suite, skipAboutYou } from "./lib.mjs";

const S = OUT;
const t = suite();
const db = await connectDb();
const b = await chromium.launch();
const p = await (await newContext(b, {}, { ip: "10.21.0.1" })).newPage();
p.setDefaultTimeout(15000);

async function state(name) {
  const ev = await db.query(`SELECT e.type, e.date::text FROM "BreedingEvent" e JOIN "Animal" a ON a.id=e."animalId" WHERE a.name=$1 ORDER BY e."createdAt"`, [name]);
  const rem = await db.query(`SELECT r.type, r."dueDate"::text AS due, r.status, (r."resultEventId" IS NOT NULL) AS rec FROM "Reminder" r JOIN "Animal" a ON a.id=r."animalId" WHERE a.name=$1 AND r.status<>'CANCELLED' ORDER BY r."dueDate"`, [name]);
  return {
    events: ev.rows.map((r) => `${r.type}@${r.date}`).join(", ") || "-",
    open: rem.rows.map((r) => `${r.type}@${r.due} ${r.status}${r.rec ? " (+event)" : ""}`).join(", ") || "-",
  };
}
async function show(name, label, expect) {
  const s = await state(name);
  const ok = Object.entries(expect).every(([k, v]) => s[k] === v);
  t.check(ok, `${name} — ${label}`);
  console.log(`     events: ${s.events}\n     reminders: ${s.open}`);
  if (!ok) console.log("     expected:", expect);
}

async function add(name, tag, servedOn) {
  await p.goto(`${BASE}/animals/new`);
  await p.check("input[name=type][value=PIG]", { force: true });
  await p.check("input[name=sex][value=FEMALE]", { force: true });
  await p.fill("#name", name); await p.fill("#tagNumber", tag);
  await p.check("input[name=ageMode][value=age]", { force: true }); await p.fill("#ageYears", "2");
  // A new female opens on her own page, which asks when she was crossed.
  await p.click("button[type=submit]"); await skipAboutYou(p); await p.waitForURL("**/animals/c*");
  const id = p.url().split("/animals/")[1];
  await logEvent(p, id, "Crossed", servedOn);
  return id;
}

/** The Today row (or top block) for this animal's job. */
async function today() {
  await p.goto(`${BASE}/today`);
  await p.getByRole("main").getByRole("heading", { level: 1 }).waitFor();
  await p.waitForLoadState("networkidle");
}
let asked = null; // the last question shown
async function answer(name, answerLabel, shot) {
  await today();
  const row = p.getByRole("main").locator("section, li").filter({ hasText: name }).filter({ has: p.getByRole("button", { name: /^(Mark as done|Done)$/ }) }).first();
  await row.getByRole("button", { name: /^(Mark as done|Done)$/ }).click();
  const group = p.getByRole("group");
  if (answerLabel) {
    await group.waitFor();
    asked = await group.getAttribute("aria-label");
    if (shot) await p.screenshot({ path: `${S}/${shot}` });
    await group.getByRole("button", { name: answerLabel, exact: true }).click();
  }
  await p.waitForFunction((n) => {
    const t = document.querySelector("main")?.innerText ?? "";
    return !document.querySelector('[role=group]') && t.includes(n);
  }, name, { polling: 50, timeout: 15000 });
  await p.waitForLoadState("networkidle");
  await p.waitForTimeout(300);
}
async function undo(name) {
  await today();
  const row = p.getByRole("main").locator("li").filter({ hasText: name }).filter({ has: p.getByRole("button", { name: "Undo" }) }).first();
  await row.getByRole("button", { name: "Undo" }).click();
  await row.waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
  await p.waitForLoadState("networkidle");
  await p.waitForTimeout(300);
}

// Sign up a fresh farmer.
await signUp(p, phone("222"), "4321");

// ---- Heat check (sow served 21 days ago: heat check due today) ----
await add("Heidi", "H01", D("2026-11-30"));
await show("Heidi", "served 21 days ago", { events: `SERVED@${D("2026-11-30")}`, open: `HEAT_CHECK@${D("2026-12-21")} PENDING, PREGNANCY_CHECK@${D("2026-12-28")} PENDING, BIRTH_DUE@${D("2027-03-17")} PENDING` });

await answer("Heidi", "Yes", "q-heat.png");
t.check(asked === "Is she on heat again?", "the heat check after a crossing asks: Is she on heat again?", asked);
await p.screenshot({ path: `${S}/q-heat-done.png`, fullPage: true });
console.log("     Today shows:", (await p.getByRole("main").locator("li").filter({ hasText: "Heidi" }).first().innerText()).replace(/\n+/g, " | "));
await show("Heidi", "heat check → Yes", { events: `SERVED@${D("2026-11-30")}, IN_HEAT@${D("2026-12-21")}`, open: `HEAT_CHECK@${D("2026-12-21")} DONE (+event), HEAT_CHECK@${D("2027-01-11")} PENDING` });
await undo("Heidi");
await show("Heidi", "Undo after Yes", { events: `SERVED@${D("2026-11-30")}`, open: `HEAT_CHECK@${D("2026-12-21")} PENDING, PREGNANCY_CHECK@${D("2026-12-28")} PENDING, BIRTH_DUE@${D("2027-03-17")} PENDING` });

await answer("Heidi", "No");
await show("Heidi", "heat check → No", { events: `SERVED@${D("2026-11-30")}`, open: `HEAT_CHECK@${D("2026-12-21")} DONE, PREGNANCY_CHECK@${D("2026-12-28")} PENDING, BIRTH_DUE@${D("2027-03-17")} PENDING` });
await undo("Heidi");
await show("Heidi", "Undo after No", { events: `SERVED@${D("2026-11-30")}`, open: `HEAT_CHECK@${D("2026-12-21")} PENDING, PREGNANCY_CHECK@${D("2026-12-28")} PENDING, BIRTH_DUE@${D("2027-03-17")} PENDING` });

// Cancel closes the question without saving anything.
await today();
await p.getByRole("button", { name: "Mark as done" }).click();
await p.getByRole("group").getByRole("button", { name: "Cancel" }).click();
await p.getByRole("button", { name: "Mark as done" }).waitFor();
await show("Heidi", "Cancel", { events: `SERVED@${D("2026-11-30")}`, open: `HEAT_CHECK@${D("2026-12-21")} PENDING, PREGNANCY_CHECK@${D("2026-12-28")} PENDING, BIRTH_DUE@${D("2027-03-17")} PENDING` });

// ---- Pregnancy check (sow served 31 days ago: check was due 3 days ago) ----
await add("Pearl", "P01", D("2026-11-20"));
await show("Pearl", "served 31 days ago", { events: `SERVED@${D("2026-11-20")}`, open: `PREGNANCY_CHECK@${D("2026-12-18")} PENDING, BIRTH_DUE@${D("2027-03-07")} PENDING` });

await answer("Pearl", "Yes", "q-preg.png");
await show("Pearl", "pregnancy check → Yes", { events: `SERVED@${D("2026-11-20")}, PREGNANCY_CONFIRMED@${D("2026-12-21")}`, open: `PREGNANCY_CHECK@${D("2026-12-18")} DONE (+event), BIRTH_DUE@${D("2027-03-07")} PENDING` });
await undo("Pearl");
await show("Pearl", "Undo after Yes", { events: `SERVED@${D("2026-11-20")}`, open: `PREGNANCY_CHECK@${D("2026-12-18")} PENDING, BIRTH_DUE@${D("2027-03-07")} PENDING` });

await answer("Pearl", "No");
await show("Pearl", "pregnancy check → No", { events: `SERVED@${D("2026-11-20")}, NOT_PREGNANT@${D("2026-12-21")}`, open: `PREGNANCY_CHECK@${D("2026-12-18")} DONE (+event)` });
await undo("Pearl");
await show("Pearl", "Undo after No", { events: `SERVED@${D("2026-11-20")}`, open: `PREGNANCY_CHECK@${D("2026-12-18")} PENDING, BIRTH_DUE@${D("2027-03-07")} PENDING` });

// Not sure: the job stays open and is asked again in 7 days.
await answer("Pearl", "Not sure");
await show("Pearl", "pregnancy check → Not sure: still open", { events: `SERVED@${D("2026-11-20")}`, open: `PREGNANCY_CHECK@${D("2026-12-18")} PENDING, BIRTH_DUE@${D("2027-03-07")} PENDING` });
const askAgain = async () =>
  (await db.query(`SELECT to_char(r."snoozedUntil",'YYYY-MM-DD') s FROM "Reminder" r JOIN "Animal" a ON a.id=r."animalId" WHERE a.name='Pearl' AND r.type='PREGNANCY_CHECK'`)).rows[0].s;
t.check((await askAgain()) === D("2026-12-28"), "Not sure: asked again in 7 days", await askAgain());
const againText = `We’ll ask you again on ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${D("2026-12-28")}T00:00:00Z`))}`;
await today();
const pearlRow = p.getByRole("main").locator("li").filter({ hasText: "Pearl" }).first();
t.check((await pearlRow.innerText()).includes(againText) && (await pearlRow.getByRole("button", { name: "Undo" }).count()) === 1, `Today: "${againText}", with Undo`, (await pearlRow.innerText()).replace(/\n/g, " / "));
const pearlId = (await db.query(`SELECT id FROM "Animal" WHERE name='Pearl'`)).rows[0].id;
await p.goto(`${BASE}/animals/${pearlId}`); await p.waitForLoadState("networkidle");
const card = p.getByRole("region", { name: "Her next job" });
t.check((await card.innerText()).includes(againText) && (await card.getByRole("button", { name: "Mark as done" }).count()) === 0, "her page: we'll ask again, no Mark as done", (await card.innerText()).replace(/\n/g, " / "));
// The next day, it is hidden from Today (and still open).
await db.query(`UPDATE "Reminder" SET "snoozedUntil" = "snoozedUntil" - interval '1 day' WHERE type='PREGNANCY_CHECK' AND "animalId"=$1`, [pearlId]);
await today();
t.check(!(await p.getByRole("main").innerText()).includes("Pearl"), "the days after: hidden from Today until asked again");
// The day it is asked again: due today, not late.
await db.query(`UPDATE "Reminder" SET "snoozedUntil" = $2::date WHERE type='PREGNANCY_CHECK' AND "animalId"=$1`, [pearlId, D("2026-12-21")]);
await today();
const back = (await p.getByRole("main").locator("li, section").filter({ hasText: "Pearl" }).last().innerText()).replace(/\n/g, " / ");
t.check(!/late/i.test(back) && !back.includes("ask you again"), "asked again on the day: due, not late", back);
// Undo straight after Not sure asks now again.
await answer("Pearl", "Not sure");
await undo("Pearl");
await show("Pearl", "Undo after Not sure", { events: `SERVED@${D("2026-11-20")}`, open: `PREGNANCY_CHECK@${D("2026-12-18")} PENDING, BIRTH_DUE@${D("2027-03-07")} PENDING` });
t.check((await askAgain()) === null, "Undo after Not sure: asked now", await askAgain());

// ---- A heat check from "In heat" (not after a crossing) asks the plain question ----
{
  await p.goto(`${BASE}/animals/new`);
  await p.check("input[name=type][value=PIG]", { force: true });
  await p.check("input[name=sex][value=FEMALE]", { force: true });
  await p.fill("#name", "Ivy"); await p.fill("#tagNumber", "I01");
  await p.check("input[name=ageMode][value=age]", { force: true }); await p.fill("#ageYears", "2");
  await p.click("button[type=submit]"); await skipAboutYou(p); await p.waitForURL("**/animals/c*");
  const ivy = p.url().split("/animals/")[1];
  await logEvent(p, ivy, "In heat", D("2026-11-30"));
  await p.goto(`${BASE}/animals/${ivy}`); await p.waitForLoadState("networkidle");
  // Not crossed: the heat check is in Her jobs.
  await p.getByRole("main").locator("li").filter({ hasText: "Check for heat" }).getByRole("button", { name: "Done" }).click();
  const q = await p.getByRole("group", { name: /\?$/ }).getAttribute("aria-label");
  t.check(q === "Is she on heat?", "heat check after In heat (no crossing): Is she on heat?", q);
  await p.getByRole("group", { name: /\?$/ }).getByRole("button", { name: "Cancel" }).click();
}

// ---- Birth reminder: no question (sow served 111 days ago: get ready for birth was due 4 days ago) ----
await add("Bessie", "B01", D("2026-09-01"));
await show("Bessie", "served 111 days ago", { events: `SERVED@${D("2026-09-01")}`, open: `BIRTH_DUE@${D("2026-12-17")} PENDING` });
await answer("Bessie", null);
await show("Bessie", "get ready for birth → Done (no question)", { events: `SERVED@${D("2026-09-01")}`, open: `BIRTH_DUE@${D("2026-12-17")} DONE` });
await undo("Bessie");
await show("Bessie", "Undo", { events: `SERVED@${D("2026-09-01")}`, open: `BIRTH_DUE@${D("2026-12-17")} PENDING` });

// ---- Same question on the animal page ----
const heidi = (await db.query(`SELECT id FROM "Animal" WHERE name='Heidi'`)).rows[0].id;
await p.goto(`${BASE}/animals/${heidi}`);
// Her next job is the card at the top: "Mark as done", then the question.
await p.getByRole("button", { name: /^(Mark as done|Done)$/ }).first().click();
// The question (not "Something else happened", which is a group too).
const question = p.getByRole("group", { name: /\?$/ });
const q = await question.getAttribute("aria-label");
await question.getByRole("button", { name: "Yes", exact: true }).click();
await question.waitFor({ state: "detached" });
await p.waitForLoadState("networkidle");
console.log(`     animal page asked: "${q}"`);
t.check(q === "Is she on heat again?", "her page asks the same: Is she on heat again?", q);
await show("Heidi", "animal page heat check → Yes", { events: `SERVED@${D("2026-11-30")}, IN_HEAT@${D("2026-12-21")}`, open: `HEAT_CHECK@${D("2026-12-21")} DONE (+event), HEAT_CHECK@${D("2027-01-11")} PENDING` });
await undo("Heidi");
await show("Heidi", "Undo from Today", { events: `SERVED@${D("2026-11-30")}`, open: `HEAT_CHECK@${D("2026-12-21")} PENDING, PREGNANCY_CHECK@${D("2026-12-28")} PENDING, BIRTH_DUE@${D("2027-03-17")} PENDING` });

await b.close();
await db.end();
t.done();
