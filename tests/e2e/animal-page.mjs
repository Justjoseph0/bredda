// A female's page: the question for where she is now, on a 360x640 phone. Today / Yesterday save at
// once with Undo, "I don't know the date" saves nothing, the card turns red only when late, a male's
// page is one line, and farmers never read "Open" or "Served".
import { chromium } from "playwright";
import { BASE, OUT, SMALL_PHONE, TODAY, addDays, connectDb, makeEvent, makeJob, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const ctx = await newContext(b, { ...SMALL_PHONE, timezoneId: "Africa/Lagos" }, { ip: "10.50.0.1" });
const p = await ctx.newPage();
p.setDefaultTimeout(15000);
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));

const number = phone("483");
await signUp(p, number, "3579");
const userId = (await db.query(`SELECT id FROM "User" WHERE phone=$1`, [`+234${number.replace(/\D/g, "").slice(1)}`])).rows[0].id;

async function add({ name, tag, sex = "FEMALE" }) {
  await p.goto(`${BASE}/animals/new`);
  await p.check("input[name=type][value=PIG]", { force: true });
  await p.check(`input[name=sex][value=${sex}]`, { force: true });
  await p.fill("#name", name);
  if (tag) await p.fill("#tagNumber", tag);
  await p.check("input[name=ageMode][value=age]", { force: true });
  await p.fill("#ageYears", "2");
  await p.click("button[type=submit]");
  await p.waitForURL((u) => u.pathname !== "/animals/new");
  await p.waitForLoadState("networkidle");
  return (await db.query(`SELECT id FROM "Animal" WHERE name=$1 AND "userId"=$2`, [name, userId])).rows[0].id;
}
const events = async (id) =>
  (await db.query(`SELECT type, date::text FROM "BreedingEvent" WHERE "animalId"=$1 ORDER BY date, "createdAt"`, [id])).rows
    .map((r) => `${r.type}@${r.date}`)
    .join(", ");
const pending = async (id) =>
  (await db.query(`SELECT type FROM "Reminder" WHERE "animalId"=$1 AND status='PENDING' ORDER BY "dueDate"`, [id])).rows.map((r) => r.type).join(", ");
// Next keeps the screen just left in the page, hidden, for the back button: look only at what shows.
const main = () => p.locator("main").filter({ visible: true });
const navTop = () => p.locator("nav").filter({ visible: true }).last().evaluate((e) => e.getBoundingClientRect().top);
const bottomOf = (loc) => loc.evaluate((e) => e.getBoundingClientRect().bottom);
const noOpenOrServed = async (where) => {
  const text = await main().innerText();
  check(!/\bOpen\b|\bServed\b/i.test(text), `${where}: never "Open" or "Served"`, text.match(/.{0,30}\b(Open|Served)\b.{0,30}/i)?.[0]);
};

// ---- A new female opens on her page, the question first, all on a 360x640 screen ----
const mama = await add({ name: "Mama Pig", tag: "014" });
check(p.url() === `${BASE}/animals/${mama}`, "new female: her page opens", p.url());
check((await p.locator("header").filter({ visible: true }).count()) === 0, "no logo row on her page");
check(
  (await p.getByRole("img", { name: /ear tag/ }).getAttribute("aria-label")) === "Her ear tag: Mama Pig, not crossed yet",
  "ear tag: name, not crossed yet",
);
check(await p.getByRole("heading", { name: "Mama Pig", level: 1 }).isVisible(), "her name beside the tag");
check((await main().innerText()).includes("Pig · Tag 014"), "Pig · Tag 014 under the name");
const q = p.getByRole("region", { name: "When did you cross her?" });
const nav = await navTop();
for (const name of ["Today", "Yesterday", "Pick a date", "I don’t know the date", "She’s on heat now"]) {
  const btn = q.getByRole("button", { name, exact: true });
  check((await btn.isVisible()) && (await bottomOf(btn)) <= nav, `360x640: "${name}" shows without scrolling`);
}
// The date buttons come straight after the question; "I don't know the date" is under Pick a date.
const y = async (name) => (await q.getByRole("button", { name, exact: true }).boundingBox()).y;
check((await y("Today")) < (await y("Pick a date")) && (await y("Pick a date")) < (await y("I don’t know the date")), "order: date buttons, then I don't know the date");
// Edit lines up with the right edge of the card below.
const editRight = await p.getByRole("link", { name: "Edit" }).evaluate((e) => {
  const r = document.createRange();
  r.selectNodeContents(e);
  return Math.max(...[...e.childNodes].map((n) => (r.selectNode(n), r.getBoundingClientRect().right)));
});
const cardRight = (await q.boundingBox()).x + (await q.boundingBox()).width;
check(Math.abs(editRight - cardRight) <= 2, "Edit lines up with the card's right edge", { editRight, cardRight });
await noOpenOrServed("not crossed");

// "I don't know the date": nothing saved, she stays not crossed.
await q.getByRole("button", { name: "I don’t know the date" }).click();
check(await q.getByText("Come back when she’s on heat or you cross her.").isVisible(), "I don't know: come back when on heat or crossed");
await p.waitForTimeout(500);
check((await events(mama)) === "" && (await pending(mama)) === "", "I don't know: nothing saved");
await q.getByRole("button", { name: "I know the date" }).click();

// Today: saved at once, the next job shows, with Undo on one line.
await q.getByRole("button", { name: "Today", exact: true }).click();
const saved = p.getByRole("status").filter({ hasText: "Saved" });
await saved.waitFor();
check((await saved.innerText()).replace(/\s+/g, " ").trim() === "Saved: Crossed today Undo", "Saved: Crossed today, Undo", await saved.innerText());
const savedBox = await saved.boundingBox();
await saved.screenshot({ path: `${OUT}/animal-page-saved.png` });
const savedLines = await saved.locator("p").first().evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
check(savedLines === 1, "Saved and Undo fit on one line", { lines: savedLines, height: savedBox.height });
check((await events(mama)) === `SERVED@${TODAY}`, "crossed today", await events(mama));
check((await pending(mama)) === "HEAT_CHECK, PREGNANCY_CHECK, BIRTH_DUE", "reminders made", await pending(mama));
const card = p.getByRole("region", { name: "Her next job" });
check((await card.innerText()).includes("Check for heat") && (await card.innerText()).includes("In 21 days"), "next job: check for heat in 21 days");
check((await card.innerText()).includes("days to birth"), "days to birth");
check(await card.getByRole("progressbar", { name: "From crossing to birth" }).isVisible(), "a line from crossed to birth");
check((await card.evaluate((e) => getComputedStyle(e).backgroundColor)) === "rgb(43, 23, 17)", "dark brown card", await card.evaluate((e) => getComputedStyle(e).backgroundColor));
await noOpenOrServed("crossed");

// Undo: the crossing is gone and so are its reminders.
await saved.getByRole("button", { name: "Undo" }).click();
await p.getByRole("region", { name: "When did you cross her?" }).waitFor();
check((await events(mama)) === "" && (await pending(mama)) === "", "Undo: crossing and reminders gone", `${await events(mama)} / ${await pending(mama)}`);

// Yesterday.
await p.getByRole("button", { name: "Yesterday", exact: true }).click();
await saved.waitFor();
check((await events(mama)) === `SERVED@${addDays(TODAY, -1)}`, "Yesterday: crossed yesterday", await events(mama));

// ---- "She's on heat now" ----
const ada = await add({ name: "Adaeze", tag: "21" });
await p.getByRole("button", { name: "She’s on heat now" }).click();
await saved.waitFor();
check((await events(ada)) === `IN_HEAT@${TODAY}`, "on heat now: In heat today");
check(await p.getByRole("region", { name: "When did you cross her?" }).isVisible(), "still asks when she was crossed");
check((await p.getByRole("button", { name: "She’s on heat now" }).count()) === 0, "on heat already saved today: not offered again");

// ---- The card turns red only when a job is late ----
async function female(name, evs, jobs) {
  const id = `e2e_animal_${Math.random().toString(16).slice(2, 14)}`;
  await db.query(
    `INSERT INTO "Animal" (id, "userId", name, type, sex, "dateOfBirth", "updatedAt") VALUES ($1, $2, $3, 'PIG', 'FEMALE', '2024-03-12', now())`,
    [id, userId, name],
  );
  for (const [type, days] of evs) await makeEvent(db, id, type, addDays(TODAY, days));
  for (const [type, days] of jobs) await makeJob(db, id, type, addDays(TODAY, days));
  return id;
}
const bg = async (region) => p.getByRole("region", { name: region }).evaluate((e) => getComputedStyle(e).backgroundColor);
const dueToday = await female("Ngozi", [["SERVED", -21]], [["HEAT_CHECK", 0], ["BIRTH_DUE", 86]]);
await p.goto(`${BASE}/animals/${dueToday}`);
check((await bg("Her next job")) === "rgb(43, 23, 17)", "job due today: still dark brown");
check((await p.getByRole("region", { name: "Her next job" }).getByText("Crossed", { exact: true }).count()) === 1, "small Crossed label");
const late = await female("Bisi", [["SERVED", -23]], [["HEAT_CHECK", -2], ["BIRTH_DUE", 84]]);
await p.goto(`${BASE}/animals/${late}`);
check((await bg("Her next job")) === "rgb(200, 16, 46)", "job 2 days late: red", await bg("Her next job"));
const birth = await female("Amaka", [["SERVED", -117]], [["BIRTH_DUE", -10]]);
await p.goto(`${BASE}/animals/${birth}`);
check((await bg("Has she given birth?")) === "rgb(200, 16, 46)", "birth date passed: red");
const yes = p.getByRole("button", { name: "Yes", exact: true });
check((await yes.isVisible()) && (await bottomOf(yes)) <= (await navTop()), "Has she given birth? Yes shows without scrolling");

// ---- A long name wraps, never cut short ----
const long = await female("Big Mama Chioma Adaobi", [], []);
await p.goto(`${BASE}/animals/${long}`);
const h1 = p.getByRole("heading", { level: 1 });
check((await h1.innerText()) === "Big Mama Chioma Adaobi" && !(await main().innerText()).includes("…"), "long name in full, no …");
check(!(await p.locator("svg text").allTextContents()).some((t) => t.includes("…")), "long name on the tag: no …");

// ---- A male: his tag, name and one line ----
const boar = await add({ name: "Big Boar", tag: "B1", sex: "MALE" });
check(p.url() === `${BASE}/animals`, "new male: back to the list");
await p.goto(`${BASE}/animals/${boar}`);
await p.getByRole("heading", { name: "Big Boar", level: 1 }).waitFor();
check((await main().innerText()).includes("You can pick him when you cross a female"), "male: one short line");
check((await p.getByRole("link", { name: "Go to my females" }).count()) === 0, "male: no big box");
check((await p.getByRole("img", { name: /ear tag/ }).getAttribute("aria-label")) === "His ear tag: Big Boar, male", "male: his tag");

// ---- The list ----
await p.goto(`${BASE}/animals`);
await p.waitForLoadState("networkidle");
const row = main().locator("li", { hasText: "Big Mama Chioma Adaobi" });
check((await row.innerText()).includes("Add the day you crossed her"), "list: Add the day you crossed her");
await noOpenOrServed("animals list");
// The label sits on the name line, the job text on one line below it.
const lines = await main().locator("li a > span.min-w-0 > span.mt-0\\.5").evaluateAll((els) =>
  els.map((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))),
);
check(lines.every((n) => n === 1), "list: every job line fits on one line at 360px", lines);
await row.click();
await p.waitForURL(`**/animals/${long}`);
check(
  await p.getByRole("region", { name: "When did you cross her?" }).waitFor().then(() => true, () => false),
  "list row opens her page with the question",
);

check(errors.length === 0, "no page errors", errors.slice(0, 3));
await db.query(`DELETE FROM "User" WHERE id=$1`, [userId]);
await b.close();
await db.end();
done();
