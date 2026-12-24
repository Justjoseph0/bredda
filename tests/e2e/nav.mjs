// Switching screens: a tap shows the grey version of the new screen at once, even when the page
// was not fetched ahead and the server is slow; and no screen ever shows old jobs or another
// farmer's animals, after marking a job done, after logging out, or with the back button.
//
// The slow server is made by holding back the app's page data (not prefetches) by SLOW ms; the
// service worker is blocked for that, as it would hide the requests (it never touches page data).
import { chromium } from "playwright";
import { BASE, OUT, TODAY, addDays, connectDb, e164, logIn, makeAnimal, makeEvent, makeJob, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const SLOW = 1500;

async function slowPhone(ip) {
  const ctx = await newContext(b, { serviceWorkers: "block" }, { ip });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  await p.route("**/*", async (route) => {
    const h = route.request().headers();
    if (h["next-router-prefetch"]) return route.abort(); // as if not fetched ahead (or gone stale)
    if (h.rsc) await new Promise((r) => setTimeout(r, SLOW));
    return route.continue();
  });
  return p;
}

/**
 * Watches every frame from now on. `bad` lists texts that must never be on screen; the result
 * says when the grey screen and `want` (a selector) first showed, in ms after the tap.
 */
async function watch(p, { bad = [], want, path = "." }) {
  await p.evaluate(({ bad, want, path }) => {
    const w = (window.__w = { t0: performance.now(), grey: 0, page: 0, seen: [] });
    const loop = () => {
      const now = performance.now() - w.t0;
      const text = document.body.innerText;
      for (const t of bad) if (text.includes(t) && !w.seen.includes(t)) w.seen.push(t);
      const grey = [...document.querySelectorAll("main [role=status]")].some((e) => e.checkVisibility() && /Loading/.test(e.textContent ?? ""));
      if (!w.grey && grey) w.grey = now;
      const here = new RegExp(path).test(location.pathname);
      if (!w.page && here && !grey && [...document.querySelectorAll(want)].some((e) => e.checkVisibility())) w.page = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, { bad, want, path });
}
const result = async (p) => {
  await p.waitForFunction(() => window.__w.page > 0, null, { polling: 16, timeout: 20000 });
  return p.evaluate(() => window.__w);
};

const ANIMAL_ROW = 'main ul li a[href^="/animals/"]';

// ---- A farmer with animals and jobs ----
const pA = await slowPhone("10.30.0.1");
const A = phone("301");
await signUp(pA, A, "2580");
const userA = (await db.query(`SELECT id FROM "User" ORDER BY "createdAt" DESC LIMIT 1`)).rows[0].id;
const ada = await makeAnimal(db, userA, { name: "Adanna", type: "PIG" });
await makeEvent(db, ada, "SERVED", addDays(TODAY, -100));
await makeJob(db, ada, "BIRTH_DUE", TODAY);
const ngozi = await makeAnimal(db, userA, { name: "Ngozi", type: "GOAT" });
await makeJob(db, ngozi, "HEAT_CHECK", addDays(TODAY, 3));
await pA.goto(`${BASE}/today`);
await pA.getByRole("heading", { name: /1 job/ }).waitFor();

// ---- Each screen switches at once ----
const ON = { today: "^/today$", animals: "^/animals$", animal: "^/animals/(?!new)[^/]+$", settings: "^/settings$" };
const taps = [
  ["Today -> Animals tab", 'nav a[href="/animals"]', ANIMAL_ROW, "My animals", ON.animals],
  ["Animals -> an animal", `${ANIMAL_ROW} >> nth=0`, "main h1", "About her", ON.animal],
  // An animal's page has no logo row (and so no Settings button): go through Today.
  ["Animal -> Today tab", 'nav a[href="/today"]', "main h1", "job today", ON.today],
  ["Today -> Settings", 'header a[href="/settings"]', "main h2", "Account", ON.settings],
  ["Settings -> Today tab", 'nav a[href="/today"]', "main h1", "job today", ON.today],
];
for (const [name, selector, want, text, path] of taps) {
  await pA.waitForLoadState("networkidle").catch(() => {});
  await watch(pA, { want, path });
  await pA.tap(selector);
  await pA.waitForTimeout(200);
  await pA.screenshot({ path: `${OUT}/nav-grey-${path === ON.animal ? "animal" : path.replace(/\W/g, "")}.png` });
  const w = await result(pA);
  check(w.grey > 0 && w.grey < 300, `${name}: grey screen at once`, `${Math.round(w.grey)}ms`);
  check(w.page >= SLOW, `${name}: then the page (server held ${SLOW}ms)`, `${Math.round(w.page)}ms`);
  const shown = await pA.locator("main").filter({ visible: true }).allInnerTexts();
  check(shown.length === 1 && shown[0].includes(text), `${name}: right screen`, shown.map((t) => t.slice(0, 60)));
}
// The tab bar follows at once too: during the grey screen, the tapped tab is the current one.
await pA.waitForLoadState("networkidle").catch(() => {});
await pA.tap('nav a[href="/animals"]');
await pA.waitForTimeout(150);
check((await pA.locator('nav a[aria-current="page"]').filter({ visible: true }).getAttribute("href")) === "/animals", "tapped tab lit at once");
await pA.locator(ANIMAL_ROW).first().waitFor();
// Back to a screen kept hidden by Next.js: never another screen's grey version.
await pA.waitForLoadState("networkidle").catch(() => {});
await watch(pA, { bad: ["Loading your animals…"], want: "main h1", path: ON.today });
await pA.tap('nav a[href="/today"]');
await result(pA);
const back = await pA.evaluate(() => window.__w);
check(!back.seen.length, "back to Today: no Animals grey screen on it", back.seen);

// ---- Marking a job done: never shown as waiting again ----
await pA.getByRole("button", { name: "Mark as done" }).click();
await pA.getByRole("heading", { name: "Today", exact: true }).waitFor();
await pA.waitForLoadState("networkidle").catch(() => {});
await pA.tap('nav a[href="/animals"]');
await pA.locator(ANIMAL_ROW).first().waitFor();
await pA.waitForLoadState("networkidle").catch(() => {});
await watch(pA, { bad: ["1 job", "Mark as done"], want: "main h1", path: ON.today });
await pA.tap('nav a[href="/today"]');
await result(pA);
await pA.waitForTimeout(500);
const afterDone = await pA.evaluate(() => window.__w);
check(afterDone.seen.length === 0, "after Done: the job never shows as waiting again", afterDone.seen);

// ---- Log out, another farmer logs in on the same phone ----
await pA.tap('header a[href="/settings"]');
await pA.getByRole("button", { name: "Log out" }).waitFor();
await pA.getByRole("button", { name: "Log out" }).click();
await pA.waitForURL((u) => !/\/(settings|today|animals)/.test(u.pathname));
// The back button after logging out shows none of her animals.
await watch(pA, { bad: ["Adanna", "Ngozi"], want: "body" });
await pA.goBack().catch(() => {});
await pA.waitForTimeout(2500);
const afterBack = await pA.evaluate(() => window.__w ?? { seen: [] }).catch(() => ({ seen: [] }));
check(!afterBack.seen?.length && !(await pA.locator("body").innerText()).match(/Adanna|Ngozi/), "back after log out: no animals of the farmer who left", afterBack.seen);

const B = phone("302");
await signUp(pA, B, "1357");
const userB = (await db.query(`SELECT id FROM "User" WHERE phone=$1`, [e164("302")])).rows[0].id;
await makeAnimal(db, userB, { name: "Chioma", type: "PIG" });
for (const [name, selector, want, path] of [
  ["B: Today -> Animals", 'nav a[href="/animals"]', ANIMAL_ROW, ON.animals],
  ["B: Animals -> an animal", `${ANIMAL_ROW} >> nth=0`, "main h1", ON.animal],
  ["B: Animal -> Today", 'nav a[href="/today"]', "main h1", ON.today],
  ["B: Today -> Animals", 'nav a[href="/animals"]', ANIMAL_ROW, ON.animals],
]) {
  await pA.waitForLoadState("networkidle").catch(() => {});
  await watch(pA, { bad: ["Adanna", "Ngozi"], want, path });
  await pA.tap(selector);
  await result(pA);
  await pA.waitForTimeout(300);
  const w = await pA.evaluate(() => window.__w);
  check(w.seen.length === 0, `${name}: nothing of the farmer who logged out`, w.seen);
}
check((await pA.locator(ANIMAL_ROW).allInnerTexts()).join(" ").includes("Chioma"), "the new farmer sees her own animal");
// And the first farmer can log back in elsewhere, with her data.
const pA2 = await (await newContext(b, {}, { ip: "10.30.0.2" })).newPage();
await logIn(pA2, A, "2580");
await pA2.goto(`${BASE}/animals`);
await pA2.locator(ANIMAL_ROW).first().waitFor();
check((await pA2.locator(ANIMAL_ROW).allInnerTexts()).join(" ").match(/Adanna/) && !(await pA2.locator("main").innerText()).includes("Chioma"), "each farmer sees only her own animals");

await b.close();
await db.end();
done();
