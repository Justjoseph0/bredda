// Animals list: rows, order, late text, the red rule, 6 rows on screen; days late counted from
// the birth date; tapping a row opens her page.
import { chromium } from "playwright";
import { BASE, OUT, TODAY, D, connectDb, logEvent as logOn, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const S = OUT;
const db = await connectDb();
const b = await chromium.launch();
const p = await (await newContext(b, {}, { ip: "10.20.0.1" })).newPage();
p.setDefaultTimeout(15000);
const run = phone("777").slice(-4);
const ids = {};

async function add(name, { type = "PIG", sex = "FEMALE" } = {}) {
  await p.goto(`${BASE}/animals/new`);
  await p.check(`input[name=type][value=${type}]`, { force: true });
  await p.check(`input[name=sex][value=${sex}]`, { force: true });
  await p.fill("#name", name); await p.fill("#tagNumber", `${name.slice(0, 2).toUpperCase()}${run}`);
  await p.check("input[name=ageMode][value=age]", { force: true }); await p.fill("#ageYears", "3");
  await p.click("button[type=submit]");
  await p.waitForURL((u) => u.pathname !== "/animals/new");
  const r = await db.query(`SELECT id FROM "Animal" WHERE name=$1 ORDER BY "createdAt" DESC LIMIT 1`, [name]);
  ids[name] = r.rows[0].id;
  // A new female opens on her own page; a male goes back to the list.
  const want = sex === "FEMALE" ? `${BASE}/animals/${ids[name]}` : `${BASE}/animals`;
  check(p.url() === want, `${name}: after adding, ${sex === "FEMALE" ? "her page" : "the list"}`, p.url());
}
async function logEvent(name, label, date) {
  await logOn(p, ids[name], label, date);
}
/** Moves her events and reminders so her first pending job is `late` days late. */
async function makeLate(name, late) {
  const r = await db.query(`SELECT ($2::date - "dueDate") AS d FROM "Reminder" WHERE "animalId"=$1 AND status='PENDING' ORDER BY "dueDate" LIMIT 1`, [ids[name], TODAY]);
  const shift = late - r.rows[0].d;
  await db.query(`UPDATE "BreedingEvent" SET date = date - $2::int WHERE "animalId"=$1`, [ids[name], shift]);
  await db.query(`UPDATE "Reminder" SET "dueDate" = "dueDate" - $2::int WHERE "animalId"=$1`, [ids[name], shift]);
}
async function list() {
  await p.goto(`${BASE}/animals`);
  await p.getByRole("main").getByRole("list").first().waitFor();
  await p.waitForLoadState("networkidle");
}

await signUp(p, phone("777"), "8642");

// Mama Ngozi: served 131 days ago, so her birth was expected 17 days ago and "Get ready" was due 24 days ago.
await add("Mama Ngozi"); await logEvent("Mama Ngozi", "Served", D("2026-08-12"));
await add("Ada"); await logEvent("Ada", "In heat", TODAY); await makeLate("Ada", 25);
await add("Bisi"); await logEvent("Bisi", "In heat", TODAY); await makeLate("Bisi", 2);
await add("Chika"); await logEvent("Chika", "Served", TODAY);
await add("Dupe");
await add("Boss", { sex: "MALE" });
await add("Efe", { type: "GOAT" }); await logEvent("Efe", "Served", TODAY);

await list();
const main = p.getByRole("main");
const pigRows = main.locator("section", { has: p.getByRole("heading", { name: /^Pigs/ }) }).locator("li");
const names = await pigRows.evaluateAll((els) => els.map((e) => e.querySelector("a span span span span").textContent));
console.log("pig order:", names.join(" | "));
check(names.slice(0, 3).join(",") === "Ada,Mama Ngozi,Bisi", "late animals at the top, latest first");
check(names.slice(3).join(",") === "Boss,Chika,Dupe", "the rest by name");
const line = async (n) => (await pigRows.filter({ hasText: n }).innerText()).replace(/\n/g, " / ");
for (const n of names) console.log("  row:", await line(n));
check((await line("Mama Ngozi")).includes("Has she given birth? 17 days late"), "Mama Ngozi: 17 days late (from birth date)", await line("Mama Ngozi"));
check((await line("Ada")).includes("25 days late"), "Ada: 25 days late");
check((await line("Bisi")).includes("2 days late"), "Bisi: 2 days late");
check((await line("Dupe")).includes("Add the day you crossed her"), "Dupe: not crossed, asks for the day", await line("Dupe"));
check((await line("Dupe")).includes("Not crossed") && !/\bOpen\b/.test(await line("Dupe")), "Dupe: label Not crossed, never Open", await line("Dupe"));
check((await line("Boss")).includes("Male · no jobs"), "Boss: male, no jobs", await line("Boss"));
check((await line("Ada")).includes(`Tag AD${run}`), "tag beside name");
const colour = (n) => pigRows.filter({ hasText: n }).getByText(/days? late|no jobs|in \d+ days?/).evaluate((e) => getComputedStyle(e).color);
/** Clearly red: a strong red channel, little green and blue (the late-job red is #c8102e). */
const red = (c) => {
  const [r, g, bl] = c.match(/\d+/g).map(Number);
  return r > 150 && g < 70 && bl < 90;
};
check(red(await colour("Ada")), "25 days late is red", await colour("Ada"));
check(red(await colour("Mama Ngozi")), "17 days late is red");
check(!red(await colour("Bisi")), "2 days late is grey", await colour("Bisi"));
check((await main.locator("li button").count()) === 0, "no buttons inside rows");
check((await main.getByText(/Birth due/).count()) === 0, "no birth due lines");
check((await main.getByRole("button", { name: "Log out" }).count()) === 0, "no Log out on the list");
check((await main.getByRole("link", { name: /Add animal/ }).count()) === 0, "no big Add button when there are animals");

// At least 6 rows fully visible above the bottom bar.
const navTop = await p.locator("nav").last().evaluate((e) => e.getBoundingClientRect().top);
const bottoms = await main.locator("li").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().bottom));
const visible = bottoms.filter((y) => y <= navTop).length;
check(visible >= 6, "at least 6 rows fit on the screen", `${visible} rows, viewport ${p.viewportSize().height}px`);
const h = await main.locator("li").first().evaluate((e) => e.getBoundingClientRect().height);
console.log("  row height:", h);
await p.screenshot({ path: `${S}/list-rows.png` });

await pigRows.filter({ hasText: "Mama Ngozi" }).click();
await p.waitForURL(`**/animals/${ids["Mama Ngozi"]}`);
check(true, "tapping a row opens her page");
await p.waitForLoadState("networkidle");
const jobs = await main.getByRole("region", { name: "Has she given birth?" }).innerText();
check(/17 days ago/i.test(jobs) && !/24 days/i.test(jobs), "her page: birth 17 days ago", jobs.replace(/\n/g, " / ").slice(0, 160));
await p.locator("summary", { hasText: "Something else happened" }).click();
check((await p.getByRole("button", { name: "In heat", exact: true }).count()) === 1, "In heat button still on her page");
await p.screenshot({ path: `${S}/list-her-page.png` });

await p.goto(`${BASE}/today`); await p.waitForLoadState("networkidle");
await p.getByRole("button", { name: /^Show \d+ more$/ }).click().catch(() => {});
const t = await main.innerText();
const mamaToday = t.split("\n").filter((l, i, a) => a[i - 1]?.includes("Mama Ngozi") || l.includes("Mama Ngozi")).join(" / ");
check(t.includes("17 days late") && !t.includes("24 days late"), "Today: 17 days late", mamaToday);
await p.screenshot({ path: `${S}/list-today.png` });

await p.goto(`${BASE}/settings`); await p.waitForLoadState("networkidle");
check((await main.getByRole("button", { name: "Log out" }).count()) === 1, "Log out is in Settings");

await b.close();
await db.end();
done();
