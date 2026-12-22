// Births: "Has she given birth?" after "Get ready for birth" was already done, Not yet / Yes /
// Undo, cycle-ended cases, a birth date before the service, and a wrong "Gave birth" deleted from
// her page. Dates are counted from today (see D in lib.mjs).
import { chromium } from "playwright";
import { BASE, OUT, D, dayMonthYear, connectDb, newContext, phone, signUp, suite } from "./lib.mjs";

const S = OUT;
const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const p = await (await newContext(b, {}, { ip: "10.22.0.1" })).newPage();
p.setDefaultTimeout(15000);
const run = phone("888").slice(-4);
const ids = {};

async function add(name, servedOn) {
  await p.goto(`${BASE}/animals/new`);
  await p.check("input[name=type][value=PIG]", { force: true });
  await p.check("input[name=sex][value=FEMALE]", { force: true });
  await p.fill("#name", name); await p.fill("#tagNumber", `${name.slice(0, 2)}${run}`);
  await p.check("input[name=ageMode][value=age]", { force: true }); await p.fill("#ageYears", "3");
  await p.click("button[type=submit]"); await p.waitForURL(`${BASE}/animals`);
  await p.getByText(name, { exact: true }).first().click(); await p.waitForURL("**/animals/c*");
  ids[name] = p.url().split("/animals/")[1];
  await logEvent(name, "Served", servedOn);
}
async function logEvent(name, label, date) {
  const id = ids[name];
  await p.goto(`${BASE}/animals/${id}`); await p.waitForLoadState("networkidle");
  await p.getByRole("button", { name: label, exact: true }).click();
  if (date) await p.fill(`#date-${id}`, date);
  await p.getByRole("button", { name: "Save", exact: true }).click();
  await p.getByRole("status").filter({ hasText: "Saved" }).waitFor();
}
async function state(name) {
  const ev = await db.query(`SELECT type, date::text FROM "BreedingEvent" WHERE "animalId"=$1 ORDER BY date, "createdAt"`, [ids[name]]);
  const rem = await db.query(`SELECT type, "dueDate"::text AS due, status, "snoozedUntil"::text AS snooze, ("resultEventId" IS NOT NULL) AS rec FROM "Reminder" WHERE "animalId"=$1 AND status<>'CANCELLED' ORDER BY "dueDate"`, [ids[name]]);
  return {
    events: ev.rows.map((r) => `${r.type}@${r.date}`).join(", "),
    reminders: rem.rows.map((r) => `${r.type}@${r.due} ${r.status}${r.snooze ? ` snoozed→${r.snooze}` : ""}${r.rec ? " (+event)" : ""}`).join(", "),
  };
}
/** Moves an animal's events and reminders back in time, as if recorded earlier. */
async function shift(name, days) {
  await db.query(`UPDATE "BreedingEvent" SET date = date - $2::int WHERE "animalId"=$1`, [ids[name], days]);
  await db.query(`UPDATE "Reminder" SET "dueDate" = "dueDate" - $2::int WHERE "animalId"=$1`, [ids[name], days]);
}
async function today() {
  await p.goto(`${BASE}/today`);
  await p.getByRole("main").getByRole("heading", { level: 1 }).waitFor();
  await p.waitForLoadState("networkidle"); await p.waitForTimeout(200);
  await p.getByRole("button", { name: /^Show all/ }).click().catch(() => {});
}
/** How many times Today asks "Has she given birth?" about this animal (top block + rows). */
async function timesAsked(name) {
  const blocks = p.getByRole("main").locator("section[aria-label='Do this first'], li").filter({ hasText: name }).filter({ hasText: "Has she given birth?" }).filter({ has: p.getByRole("button", { name: /^(Mark as done|Done)$/ }) });
  return blocks.count();
}
function job(name) {
  return p.getByRole("main").locator("section[aria-label='Do this first'], li").filter({ hasText: name }).filter({ has: p.getByRole("button", { name: /^(Mark as done|Done)$/ }) }).first();
}
async function answerBirth(name, answer, date) {
  await today();
  await job(name).getByRole("button", { name: /^(Mark as done|Done)$/ }).click();
  await p.getByRole("group").getByRole("button", { name: answer, exact: true }).click();
  if (answer === "Yes") {
    await p.locator("input[type=date]").fill(date);
    await p.getByRole("button", { name: "Save birth" }).click();
    const outcome = await Promise.race([
      p.getByRole("group").waitFor({ state: "detached" }).then(() => "saved"),
      p.getByRole("group").getByRole("alert").waitFor().then(() => p.getByRole("group").getByRole("alert").innerText()),
    ]);
    return outcome;
  }
  await p.getByRole("group").waitFor({ state: "detached" });
  return "saved";
}
async function undo(name) {
  await today();
  const row = p.getByRole("main").locator("li").filter({ hasText: name }).filter({ has: p.getByRole("button", { name: "Undo" }) }).first();
  await row.getByRole("button", { name: "Undo" }).click();
  await row.waitFor({ state: "detached" }).catch(() => {});
  await p.waitForLoadState("networkidle");
}

// ---- Farmer ----
await signUp(p, phone("888"), "8642");

// ================= 1. "Get ready for birth" done, then the birth date passes =================
await add("Grace", D("2026-09-01")); // served 111 days ago: get ready for birth was due 4 days ago, birth due in 3 days
await today();
check((await job("Grace").innerText()).includes("Get ready for birth"), "before the birth date: Get ready for birth");
await job("Grace").getByRole("button", { name: /^(Mark as done|Done)$/ }).click();
await p.waitForFunction(() => !document.querySelector("[role=group]"), null, { timeout: 2000 }).catch(() => {});
check((await p.getByRole("group").count()) === 0, "Get ready for birth is just marked done (no question)");
await p.waitForLoadState("networkidle"); await p.waitForTimeout(500);
check((await state("Grace")).reminders === `BIRTH_DUE@${D("2026-12-17")} DONE`, "job done", (await state("Grace")).reminders);

await shift("Grace", 10); // served 121 days ago: birth was expected 7 days ago
await today();
check((await timesAsked("Grace")) === 1, "Today asks once", await timesAsked("Grace"));
await p.screenshot({ path: `${S}/b2-asked.png`, fullPage: true });
await p.goto(`${BASE}/animals/${ids.Grace}`); await p.waitForLoadState("networkidle");
const herJobs = p.locator("section", { has: p.getByRole("heading", { name: "Her jobs" }) });
check((await herJobs.getByText("Has she given birth?").count()) === 1, "her page asks once");
await p.goto(`${BASE}/animals`); await p.waitForLoadState("networkidle");
check((await p.getByRole("main").locator("li", { hasText: "Grace" }).innerText()).includes("Has she given birth?"), "animals list: her job is Has she given birth?");

// Not yet, then Undo.
check((await answerBirth("Grace", "Not yet")) === "saved", "Not yet saved");
check((await state("Grace")).reminders === `BIRTH_DUE@${D("2026-12-07")} DONE snoozed→${D("2026-12-22")}`, "Not yet: asked again tomorrow", (await state("Grace")).reminders);
await today();
check((await timesAsked("Grace")) === 0, "not asked again today");
check((await p.getByRole("main").locator("li", { hasText: "Grace" }).innerText()).includes("asking again tomorrow"), "listed as asking again tomorrow");
await undo("Grace");
await today();
check((await timesAsked("Grace")) === 1, "Undo Not yet: asked again (once)", await timesAsked("Grace"));

// Yes with a date before she was served: refused.
const tooEarly = await answerBirth("Grace", "Yes", D("2026-08-10"));
check(tooEarly.includes(`before she was served (${dayMonthYear(D("2026-08-22"))})`), "birth before service refused", tooEarly);
check((await p.locator("input[type=date]").getAttribute("min")) === D("2026-08-22"), "date picker starts at the service date", await p.locator("input[type=date]").getAttribute("min"));
check((await state("Grace")).events === `SERVED@${D("2026-08-22")}`, "nothing recorded", (await state("Grace")).events);

// Yes, 6 days ago.
check((await answerBirth("Grace", "Yes", D("2026-12-15"))) === "saved", "Yes saved");
let st = await state("Grace");
check(st.events === `SERVED@${D("2026-08-22")}, GAVE_BIRTH@${D("2026-12-15")}`, "birth recorded 6 days ago", st.events);
check(st.reminders === `BIRTH_DUE@${D("2026-12-07")} DONE (+event)`, "job done with the birth", st.reminders);
await today();
check((await timesAsked("Grace")) === 0, "no longer asked after the birth");
await undo("Grace");
st = await state("Grace");
check(st.events === `SERVED@${D("2026-08-22")}`, "Undo Yes removed the birth", st.events);
await today();
check((await timesAsked("Grace")) === 1, "asked again after Undo (once)", await timesAsked("Grace"));

// A wrong "Gave birth" recorded on her page, then deleted: asked again.
await logEvent("Grace", "Gave birth");
await today();
check((await timesAsked("Grace")) === 0, "Gave birth from her page: not asked");
await p.goto(`${BASE}/animals/${ids.Grace}`); await p.waitForLoadState("networkidle");
await p.getByRole("button", { name: "Delete" }).first().click();
await p.getByRole("button", { name: "Yes, delete" }).click();
await p.getByText("Gave birth", { exact: true }).last().waitFor({ state: "detached" }).catch(() => {});
await p.waitForLoadState("networkidle");
st = await state("Grace");
check(st.events === `SERVED@${D("2026-08-22")}`, "wrong birth deleted", st.events);
await today();
check((await timesAsked("Grace")) === 1, "deleting it brings the question back (once)", await timesAsked("Grace"));

// ================= 2. Cycle ended: don't ask =================
await add("Hope", D("2026-09-01")); await shift("Hope", 10);
await add("Ivy", D("2026-09-01")); await shift("Ivy", 10);
await today();
check((await timesAsked("Hope")) === 1 && (await timesAsked("Ivy")) === 1, "overdue birth asks (Hope, Ivy)");
await logEvent("Hope", "In heat");
await logEvent("Ivy", "Not pregnant");
await today();
check((await timesAsked("Hope")) === 0, "back on heat: not asked");
check((await timesAsked("Ivy")) === 0, "not pregnant: not asked");

// A service recorded so late that the birth has already passed still asks.
await add("Kemi", D("2026-08-01")); // served 142 days ago: birth was expected 28 days ago
await today();
check((await timesAsked("Kemi")) === 1, "late-recorded service with a passed birth asks once", await timesAsked("Kemi"));

// ================= 3. Wrong "Gave birth" on a pregnant sow, then deleted =================
await add("Joy", D("2026-11-20"));
await p.goto(`${BASE}/animals/${ids.Joy}`); await p.waitForLoadState("networkidle");
const before = { status: (await p.getByRole("region", { name: "Breeding status" }).innerText()).replace(/\n+/g, " | "), ...(await state("Joy")) };
console.log("Joy before:", JSON.stringify(before));
await logEvent("Joy", "Gave birth");
await p.goto(`${BASE}/animals/${ids.Joy}`); await p.waitForLoadState("networkidle");
const during = { status: (await p.getByRole("region", { name: "Breeding status" }).innerText()).replace(/\n+/g, " | "), ...(await state("Joy")) };
console.log("Joy after wrong birth:", JSON.stringify(during));
check(during.status.startsWith("STATUS | Open") && during.reminders === "", "wrong birth: Open, no jobs");
await p.getByRole("button", { name: "Delete" }).first().click();
await p.getByRole("button", { name: "Yes, delete" }).click();
await p.waitForFunction(() => !document.body.innerText.includes("Gave birth\n"), null, { timeout: 10000 }).catch(() => {});
await p.waitForLoadState("networkidle");
await p.goto(`${BASE}/animals/${ids.Joy}`); await p.waitForLoadState("networkidle");
const after = { status: (await p.getByRole("region", { name: "Breeding status" }).innerText()).replace(/\n+/g, " | "), ...(await state("Joy")) };
console.log("Joy after deleting it:", JSON.stringify(after));
check(after.status === before.status, "status and due date back", after.status);
check(after.reminders === before.reminders, "reminders back", after.reminders);
check(after.events === `SERVED@${D("2026-11-20")}`, "only the service left", after.events);

await today();
await p.screenshot({ path: `${S}/b2-today.png`, fullPage: true });
await b.close();
await db.end();
done();
