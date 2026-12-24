// Add animal: the five photo buttons (square, small files, chosen one clear without colour, old
// drawing when a photo fails), saving, and the form's error messages.
import { chromium } from "playwright";
import { BASE, DESKTOP, OUT, PIXEL_7, SMALL_PHONE, connectDb, logIn, newContext, phone, signUp, suite, skipAboutYou } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const errors = [];
const sizes = {};
const PIN = "2468";
const PHONE = phone("444");

async function page(opts, ip) {
  const p = await (await newContext(b, opts, { ip })).newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", async (r) => {
    if (r.url().includes("/photos/")) sizes[new URL(r.url()).pathname] = (await r.body().catch(() => Buffer.alloc(0))).length;
  });
  return p;
}
const ERRORS_ALERT = (p) => p.getByRole("alert").filter({ hasText: /./ }).first();

// ---- A farmer ----
{
  const p = await page(PIXEL_7, "10.24.0.1");
  await signUp(p, PHONE, PIN);
  await p.context().close();
}

// ---- Photo buttons on phones and desktop ----
for (const [name, opts] of [["phone", PIXEL_7], ["360", SMALL_PHONE], ["desktop", DESKTOP]]) {
  const p = await page(opts, "10.24.0.2");
  await logIn(p, PHONE, PIN);
  await p.goto(`${BASE}/animals/new`);
  await p.waitForLoadState("networkidle");
  const tiles = await p.evaluate(() =>
    [...document.querySelectorAll("input[name=type]")].map((i) => {
      const l = i.closest("label"), img = l.querySelector("img"), r = l.querySelector("span").getBoundingClientRect();
      return { name: l.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), loaded: !!img?.naturalWidth, pos: img && getComputedStyle(img).objectPosition };
    }),
  );
  check(
    tiles.length === 5 && tiles.every((t) => t.loaded && t.w === t.h && t.w >= 80),
    `${name}: 5 square photo buttons, loaded`,
    tiles.map((t) => `${t.name} ${t.w}x${t.h}`),
  );
  check(tiles.map((t) => t.name).join() === "Pig,Goat,Sheep,Cattle,Rabbit", `${name}: name under each`);
  check(
    JSON.stringify(tiles.map((t) => t.pos)) === JSON.stringify(["70% 50%", "39% 50%", "50% 100%", "60% 50%", "100% 50%"]),
    `${name}: photo positions keep the animal in the square`,
  );
  for (const n of ["pig", "goat", "sheep", "cattle", "rabbit"]) {
    const kb = sizes[`/photos/animals/${n}.webp`] / 1024;
    check(kb < 15, `${name}: ${n} photo under 15 KB`, `${kb.toFixed(1)} KB`);
  }
  await p.screenshot({ path: `${OUT}/add-${name}-none.png` });
  await p.getByText("Goat", { exact: true }).click();
  await p.waitForTimeout(600); // the frame's transition
  const sel = await p.evaluate(() => {
    const l = document.querySelector("input[name=type]:checked").closest("label");
    const tick = l.querySelector("span span[aria-hidden]");
    return { which: l.textContent.trim(), tick: getComputedStyle(tick).display, label: getComputedStyle(l.lastElementChild).backgroundColor, frame: getComputedStyle(l.querySelector("span")).boxShadow };
  });
  check(
    sel.which === "Goat" && sel.tick === "flex" && sel.label !== "rgba(0, 0, 0, 0)" && /0px 0px 0px 5px/.test(sel.frame),
    `${name}: chosen one has a tick, a thick frame and a dark name`,
    sel,
  );
  await p.screenshot({ path: `${OUT}/add-${name}-goat.png` });
  await p.context().close();
}

// ---- A photo that cannot load shows the old drawing ----
{
  const p = await page(PIXEL_7, "10.24.0.3");
  await p.route("**/photos/animals/pig.webp", (r) => r.abort());
  await p.route("**/photos/animals/sheep.webp", (r) => r.fulfill({ status: 404, body: "" }));
  await logIn(p, PHONE, PIN);
  await p.goto(`${BASE}/animals/new`);
  await p.waitForLoadState("networkidle");
  await p.waitForTimeout(300);
  const kinds = () =>
    p.evaluate(() =>
      [...document.querySelectorAll("input[name=type]")].map((i) => {
        const l = i.closest("label");
        return `${l.textContent.trim()}:${l.querySelector("img") ? "photo" : l.querySelector("svg") ? "drawing" : "none"}`;
      }),
    );
  const want = "Pig:drawing,Goat:photo,Sheep:drawing,Cattle:photo,Rabbit:photo";
  check((await kinds()).join() === want, "photos that fail show the old drawing (full page load)", await kinds());
  await p.screenshot({ path: `${OUT}/add-fallback.png` });
  await p.goto(`${BASE}/today`);
  await p.getByRole("link", { name: "Add", exact: true }).click();
  await p.waitForURL("**/animals/new");
  await p.waitForTimeout(800);
  check((await kinds()).join() === want, "…and after tapping Add in the bottom bar", await kinds());
  await p.context().close();
}

// ---- Saving, and what the form says when something is missing ----
{
  const p = await page(PIXEL_7, "10.24.0.4");
  await logIn(p, PHONE, PIN);
  const open = async () => {
    await p.goto(`${BASE}/animals/new`);
    await p.check("input[name=type][value=GOAT]", { force: true });
    await p.check("input[name=sex][value=FEMALE]", { force: true });
    await p.check("input[name=ageMode][value=age]", { force: true });
  };

  await open();
  await p.fill("#ageYears", "2");
  await p.click("button[type=submit]");
  await ERRORS_ALERT(p).waitFor();
  check((await ERRORS_ALERT(p).innerText()).includes("name or a tag number"), "no name and no tag: asked for one", await ERRORS_ALERT(p).innerText());

  await p.fill("#name", "Amina");
  await p.fill("#tagNumber", "G-7");
  await p.fill("#ageYears", "");
  await p.fill("#ageMonths", "12");
  await p.click("button[type=submit]");
  await p.waitForTimeout(500);
  const overflow = await p.$eval("#ageMonths", (el) => el.validity.rangeOverflow);
  check(overflow && p.url().endsWith("/animals/new"), "13th month refused by the phone before sending", p.url());
  check((await p.inputValue("#name")) === "Amina" && (await p.inputValue("#tagNumber")) === "G-7", "what was typed is kept after an error");

  await p.fill("#ageMonths", "6");
  await p.click("button[type=submit]");
  await skipAboutYou(p);
  // A new female opens on her own page, with "When did you cross her?" first.
  await p.waitForURL(/\/animals\/(?!new)[^/]+$/);
  check(await p.getByRole("heading", { name: "When did you cross her?" }).isVisible(), "saved: her page opens, asking when she was crossed");
  await p.goto(`${BASE}/animals`);
  await p.waitForLoadState("networkidle");
  const goats = p.getByRole("main").locator("section", { has: p.getByRole("heading", { name: /^Goats/ }) });
  check((await goats.innerText()).includes("Amina"), "saved: Amina is listed under Goats");
  const row = (await db.query(`SELECT type, sex, "tagNumber", "dobIsEstimated" FROM "Animal" WHERE name='Amina'`)).rows[0];
  check(row?.type === "GOAT" && row.sex === "FEMALE" && row.tagNumber === "G-7" && row.dobIsEstimated === true, "saved as a female goat, tag G-7, age estimated", row);

  await open();
  await p.fill("#name", "Bola");
  await p.fill("#tagNumber", "G-7");
  await p.fill("#ageYears", "1");
  await p.click("button[type=submit]");
  await p.getByText("You already have an animal with this tag number.").waitFor();
  check(true, "same tag twice: refused");
  check((await db.query(`SELECT 1 FROM "Animal" WHERE name='Bola'`)).rowCount === 0, "nothing saved");
  await p.context().close();
}

check(errors.length === 0, "no page errors", errors.slice(0, 3));
await b.close();
await db.end();
done();
