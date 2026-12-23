// Landing page: "today" in the calculator (also with the server clock a week ahead), the
// calculator's dates for each animal, its photo (loading, switching, steady height, failures,
// fitting a laptop screen), the sow photo, the ear tag's swing, button states, and no sideways
// scroll at any width from 768 to 1280.
import { chromium, devices } from "playwright";
import { statSync } from "node:fs";
import { BASE, MODE, WEEK_AHEAD, OUT, TODAY, DESKTOP, addDays, lagosToday, tagDate, weekdayDate, suite } from "./lib.mjs";

const { check, done } = suite();
const S = OUT;
const b = await chromium.launch();
const add = addDays;
const tagDue = tagDate;
const long = weekdayDate;
/** A date she could have been crossed on, 51 days ago, so some jobs are already past. */
const CROSSED = addDays(TODAY, -51);

async function todayAndCalculator() {
  // 1. "Today" in the HTML itself, real clock and a week later
  for (const [base, offset, label] of [[BASE, 0, "visit today"], [WEEK_AHEAD, 7, "visit with the server clock a week ahead"]]) {
    const html = await (await fetch(`${base}/`)).text();
    const today = lagosToday(offset);
    const val = html.match(/type="date"[^>]*value="([\d-]+)"|value="([\d-]+)"[^>]*type="date"/);
    const got = val && (val[1] || val[2]);
    check(got === today, `${label}: date in the HTML is the visit's date`, `${got} (expected ${today})`);
    check(html.includes(`>${tagDue(add(today, 114))}<`) && html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "").includes(long(add(today, 114))), `${label}: tag and list show due ${long(add(today, 114))}`);
  }

  const errors = [];
  const watch = (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text())); };

  // 2. Desktop behaviour
  const d = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); watch(d);
  await d.goto(`${BASE}/`); await d.waitForLoadState("networkidle");
  const today = TODAY;
  const calc = d.locator("#due-date");
  const tagText = () => calc.locator("svg[role=img]").evaluate((s) => [...s.querySelectorAll("text")].map((t) => t.textContent).join(" | "));
  const list = () => calc.locator("ol[aria-live] li").allInnerTexts();
  check((await tagText()) === `MAMA PIG | 014 | DUE | ${tagDue(add(today, 114))}`, "pig, crossed today: tag", await tagText());
  const L = await list();
  check(L.length === 4 && L[0].startsWith("Check for heat") && L[0].includes(long(add(today, 21))) && L[1].includes(long(add(today, 28))) && L[2].startsWith("Get ready for birth") && L[2].includes(long(add(today, 107))) && L[3].includes(long(add(today, 114))),
    "pig list: heat day 21, pregnancy day 28, get ready day 107, birth day 114", L.map((x) => x.replace(/\n/g, " ")));
  await calc.locator('input[type="date"]').fill(CROSSED);
  check((await tagText()).endsWith(tagDue(add(CROSSED, 114))), "picking another date changes the tag", await tagText());
  const L2 = await list();
  check(L2[0].includes("days ago") || L2[0].includes("yesterday"), "jobs already past say so", L2[0].replace(/\n/g, " "));
  const swinging = await calc.evaluate((c) => c.getAnimations({ subtree: true }).map((a) => a.animationName).join());
  check(swinging.includes("tag-nudge"), "the tag swings when the date changes", swinging);
  await calc.getByText("Goat", { exact: true }).click();
  check((await tagText()) === `MAMA GOAT | 027 | DUE | ${tagDue(add(CROSSED, 150))}`, "goat: 150 days", await tagText());
  const LG = await list();
  check(LG.length === 4 && LG[0].startsWith("Check for heat") && LG[3].includes(long(add(CROSSED, 150))), "goat list uses the app's goat timing", LG.map((x) => x.replace(/\n/g, " ")));
  for (const [t, days] of [["Sheep", 150], ["Cattle", 283], ["Rabbit", 31]]) {
    await calc.getByText(t, { exact: true }).click();
    const last = (await list()).at(-1);
    check(last.includes(long(add(CROSSED, days))), `${t}: birth ${days} days after crossing`, last.replace(/\n/g, " "));
  }
  const page = await d.locator("body").innerText();
  check(!/\bsms\b/i.test(page), "no mention of SMS anywhere");
  const img = await d.locator("img[alt^=\"Bredda's Today screen\"]").evaluate((i) => (i.scrollIntoView(), new Promise((r) => (i.complete && i.naturalWidth ? r(i.naturalWidth) : i.addEventListener("load", () => r(i.naturalWidth))))));
  check(img > 0, "Today screenshot loads", `${img}px wide`);
  await d.goto(`${BASE}/`); await d.waitForLoadState("networkidle"); await d.waitForTimeout(2800);
  await d.screenshot({ path: `${S}/rest-desktop-full.png`, fullPage: true });
  check(errors.length === 0, "no console or hydration errors", errors.slice(0, 3));

  // 3. Calculator fits one laptop screen
  for (const [w, h] of [[1440, 900], [1366, 768], [1280, 720]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    await p.goto(`${BASE}/#due-date`); await p.waitForLoadState("networkidle"); await p.waitForTimeout(300);
    const fit = await p.evaluate(() => { const s = document.querySelector("#due-date"); s.scrollIntoView(); const kids = [...s.querySelectorAll("h2, fieldset, input, ol[aria-live], p, svg, img")]; const top = Math.min(...kids.map((k) => k.getBoundingClientRect().top)); const bottom = Math.max(...kids.map((k) => k.getBoundingClientRect().bottom)); return { top: Math.round(top), bottom: Math.round(bottom), vh: innerHeight }; });
    check(fit.top >= 0 && fit.bottom <= fit.vh, `laptop ${w}x${h}: whole calculator on one screen`, fit);
    if (w === 1440) await p.screenshot({ path: `${S}/rest-desktop-calc.png` });
    if (w === 1280) await p.screenshot({ path: `${S}/rest-1280-calc.png` });
  }

  // 4. Phones
  for (const [name, ctx, file] of [["Pixel 7", devices["Pixel 7"], "rest-phone"], ["360x640", { ...devices["Pixel 7"], viewport: { width: 360, height: 640 }, screen: { width: 360, height: 640 } }, "rest-360"]]) {
    const m = await (await b.newContext(ctx)).newPage(); watch(m);
    await m.goto(`${BASE}/`); await m.waitForLoadState("networkidle");
    await m.locator("img[alt^=\"Bredda's Today screen\"]").scrollIntoViewIfNeeded(); await m.waitForTimeout(500);
    await m.evaluate(() => scrollTo(0, 0)); await m.waitForTimeout(2800);
    check((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${name}: no sideways scroll`);
    const btn = await m.locator("main > div a[href='/signup']").first().evaluate((e) => Math.round(e.getBoundingClientRect().bottom));
    check(btn <= m.viewportSize().height, `${name}: first screen still fits`, btn);
    await m.screenshot({ path: `${S}/${file}-full.png`, fullPage: true });
  }
  check(errors.length === 0, "phones: no console errors", errors.slice(0, 3));

  // 5. Reduced motion: changing the date does not move the tag
  const r = await (await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })).newPage();
  await r.goto(`${BASE}/`); await r.waitForLoadState("networkidle");
  await r.locator('#due-date input[type="date"]').fill(CROSSED); await r.waitForTimeout(100);
  check((await r.evaluate(() => document.getAnimations().length)) === 0, "reduced motion: tag does not swing on change");

}

async function earTag() {
  const ang = (p, up) => p.evaluate((up) => { let el = document.querySelector("svg[role=img]").parentElement; if (up) el = el.parentElement; const m = new DOMMatrix(getComputedStyle(el).transform); return Math.round(Math.atan2(m.b, m.a) * 1800 / Math.PI) / 10; }, up);
  const peak = async (p) => { let max = 0, min = 0; const t0 = Date.now(); while (Date.now() - t0 < 1900) { const a = await ang(p); max = Math.max(max, a); min = Math.min(min, a); await p.waitForTimeout(30); } return [min, max]; };
  const style = (l, ...props) => l.evaluate((e, props) => props.map((k) => getComputedStyle(e)[k]).join(" / "), props);

  // Desktop
  const d = await (await b.newContext(DESKTOP)).newPage();
  await d.goto(BASE);
  await d.waitForTimeout(400); const a1 = await ang(d, true); await d.waitForTimeout(400); const a2 = await ang(d, true);
  check(a1 !== a2, "load: tag swings", `${a1}° then ${a2}°`);
  await d.waitForTimeout(2400);
  check((await ang(d, true)) === 0 && (await d.evaluate(() => document.getAnimations().length)) === 0, "load: settles, nothing else animates");
  await d.screenshot({ path: `${OUT}/tag-desktop.png` });
  const box = await d.locator("svg[role=img]").first().boundingBox();
  await d.mouse.move(5, 5); await d.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const [mn, mx] = await peak(d);
  check(mx >= 7 && mn <= -4.5, "hover: clear swing both ways", `${mn}° to ${mx}°`);
  check((await ang(d)) === 0, "hover: back to straight after the swing");
  // Mouse leaves mid-swing: keeps swinging smoothly, no snap
  await d.mouse.move(5, 5); await d.waitForTimeout(100); await d.mouse.move(box.x + box.width / 2, box.y + 60); await d.waitForTimeout(200); await d.mouse.move(5, 5);
  const mid = await ang(d); check(mid !== 0, "hover: leaving mid-swing does not snap back", `${mid}°`);
  await d.waitForTimeout(1800);
  // Button and links
  const btn = d.getByRole("link", { name: "Create account" }).first();
  const bRest = await style(btn, "backgroundColor", "color"); await btn.hover(); await d.waitForTimeout(250);
  const bHover = await style(btn, "backgroundColor", "color", "boxShadow");
  check(bRest !== bHover, "button: hover changes it", `${bRest} → ${bHover}`);
  // Each press slides off the link before letting go, so it never counts as a click.
  const release = async () => { await d.mouse.move(5, 5); await d.mouse.up(); };
  await d.mouse.down(); await d.waitForTimeout(250); const bPress = await style(btn, "backgroundColor", "translate", "scale"); await release();
  check(bPress.split(" / ")[0] !== bHover.split(" / ")[0] && !bPress.endsWith("none / none"), "button: press changes it (colour, pushed down)", bPress);
  const login = d.getByRole("link", { name: "Log in" }).first();
  await d.mouse.move(5, 5); await d.waitForTimeout(200);
  const lRest = await style(login, "backgroundColor", "textDecorationColor"); await login.hover(); await d.waitForTimeout(250);
  const lHover = await style(login, "backgroundColor", "textDecorationColor");
  await d.mouse.down(); await d.waitForTimeout(250); const lPress = await style(login, "backgroundColor"); await release();
  check(lRest !== lHover && lPress !== lHover.split(" / ")[0], "Log in: hover and press change it", `${lRest} → ${lHover} → ${lPress}`);
  const logo = d.getByRole("link", { name: "Bredda home" }).first();
  await d.mouse.move(5, 5); await d.waitForTimeout(200);
  const oRest = await style(logo, "opacity"); await logo.hover(); await d.waitForTimeout(250); const oHover = await style(logo, "opacity");
  await d.mouse.down(); await d.waitForTimeout(250); const oPress = await style(logo, "opacity"); await release();
  check(d.url() === `${BASE}/`, "pressing and sliding off: still on the landing page", d.url());
  check(oRest !== oHover && oHover !== oPress, "logo: hover and press change it", `${oRest} → ${oHover} → ${oPress}`);
  await d.mouse.move(5, 5); await d.waitForTimeout(300);
  await d.goto(BASE); await d.keyboard.press("Tab");
  const rings = []; for (let i = 0; i < 3; i++) { rings.push(await d.evaluate(() => `${document.activeElement.textContent.trim()}: ${getComputedStyle(document.activeElement).outlineStyle} ${getComputedStyle(document.activeElement).outlineColor}`)); await d.keyboard.press("Tab"); }
  check(rings.every((x) => x.includes("solid") && x.includes("246, 239, 228")), "keyboard focus: off-white ring on all three", rings.join(" ; "));

  // Reduced motion
  const r = await (await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })).newPage();
  await r.goto(BASE); await r.waitForTimeout(200);
  await r.locator("svg[role=img]").first().hover(); await r.waitForTimeout(300);
  check((await r.evaluate(() => document.getAnimations().length)) === 0 && (await ang(r)) === 0, "reduced motion: no swing on load or hover");

  // Phones
  for (const [name, ctx, file] of [["Pixel 7", devices["Pixel 7"], "tag-phone"], ["360x640", { ...devices["Pixel 7"], viewport: { width: 360, height: 640 }, screen: { width: 360, height: 640 } }, "tag-360"]]) {
    const m = await (await b.newContext(ctx)).newPage();
    await m.goto(BASE); await m.waitForTimeout(3000);
    const f = await m.evaluate(() => { const r = document.querySelector("main a[href='/signup']").getBoundingClientRect(); const t = document.querySelector("svg[role=img]").getBoundingClientRect(); const h = document.querySelector("h1"); return { bottom: Math.round(r.bottom), vh: innerHeight, tagW: Math.round(t.width), h1Lines: Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)) }; });
    check(f.bottom <= f.vh, `${name}: headline, line and button fit without scrolling`, JSON.stringify(f));
    check(f.h1Lines === 2, `${name}: headline on two lines`);
    check((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${name}: no sideways scroll`);
    await m.screenshot({ path: `${OUT}/${file}.png` });
    await m.locator("svg[role=img]").first().tap(); await m.waitForTimeout(300);
    check((await ang(m)) !== 0, `${name}: touching the tag swings it`, `${await ang(m)}°`);
    const tb = m.getByRole("link", { name: "Create account" }).first(); const rest = await style(tb, "backgroundColor");
    // A finger held on the button for a second; the colour is read while it is still down.
    const bb = await tb.boundingBox();
    const cdp = await m.context().newCDPSession(m);
    const hold = cdp.send("Input.synthesizeTapGesture", { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2, duration: 1000, gestureSourceType: "touch" });
    await m.waitForTimeout(400); const pressed = await style(tb, "backgroundColor");
    await hold; await m.context().close();
    check(rest !== pressed, `${name}: pressing the button changes it`, `${rest} → ${pressed}`);
  }

}

async function sowPhoto() {
  const errors = [];
  const sizes = {};
  async function page(opts) {
    const ctx = await b.newContext(opts);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", async (r) => {
      if (r.url().includes("/photos/")) sizes[new URL(r.url()).pathname] = (await r.body().catch(() => Buffer.alloc(0))).length;
    });
    return p;
  }
  const photoReqs = (p) => p.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).filter((n) => n.includes("/photos/landing/")));

  // ---- Landing page --------------------------------------------------------------------------
  for (const [name, opts] of [
    ["phone", { ...devices["Pixel 7"] }],
    ["360", { ...devices["Pixel 7"], viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 }],
    ["desktop", { viewport: { width: 1440, height: 900 } }],
  ]) {
    const p = await page(opts);
    await p.goto(BASE + "/"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(1500);
    check((await photoReqs(p)).length === 0, `${name}: sow photo not downloaded with the first screen`, await photoReqs(p));
    const box = p.locator("img[alt^='A sow']");
    await p.mouse.wheel(0, 300);
    await box.waitFor({ timeout: 5000 });
    await p.waitForFunction(() => document.querySelector("img[alt^='A sow']")?.complete);
    const reqs = await photoReqs(p);
    check(reqs.length === 1, `${name}: one file after scrolling`, reqs.map((r) => r.split("/").pop()));
    const info = await box.evaluate((img) => {
      const r = img.getBoundingClientRect(), cs = getComputedStyle(img);
      const above = document.querySelector("main > div").getBoundingClientRect();
      const below = document.querySelector("#due-date")?.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, file: img.currentSrc.split("/").pop(), pos: cs.objectPosition, radius: cs.borderRadius,
        afterFirstScreen: Math.round(r.top - above.bottom), beforeCalc: below ? Math.round(below.top - r.bottom) : null };
    });
    check(info.w === info.vw, `${name}: full width`, info);
    check(info.radius === "0px" && info.afterFirstScreen === 0 && info.beforeCalc === 0, `${name}: between first screen and calculator, square corners`);
    if (name !== "desktop") {
      check(sizes[`/photos/landing/${info.file}`] < 100 * 1024, `${name}: phone file under 100 KB`, `${info.file} ${(sizes[`/photos/landing/${info.file}`] / 1024).toFixed(1)} KB`);
      // The phone file is cut to the box already, with floor under her snout: all of it must show.
      const ratio = await box.evaluate((img) => [img.naturalWidth / img.naturalHeight, img.clientWidth / img.clientHeight]);
      check(info.file === "sow-phone.webp" && Math.abs(ratio[0] - ratio[1]) < 0.01, `${name}: the whole phone picture shows, so the space under her snout is not cut`, ratio.map((x) => x.toFixed(3)));
    }
    else console.log(`     desktop file: ${info.file} ${(sizes[`/photos/landing/${info.file}`] / 1024).toFixed(1)} KB`);
    await box.scrollIntoViewIfNeeded();
    await p.evaluate(() => scrollBy(0, -80));
    await p.waitForTimeout(300);
    await p.screenshot({ path: `${OUT}/sow-${name}.png` });
    await p.context().close();
  }


  check(errors.length === 0, "sow photo: no page errors", errors.slice(0, 3));
}

async function calculatorPhoto() {
  const sizes = {
    desktop: DESKTOP,
    pixel7: { ...devices["Pixel 7"] },
    "360x640": { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  };
  const ANIMALS = ["Pig", "Goat", "Sheep", "Cattle", "Rabbit"];

  const errors = [];

  async function open(name, ctxOpts = {}) {
    const ctx = await b.newContext({ ...sizes[name], ...ctxOpts });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    const reqs = [];
    p.on("request", (r) => r.url().includes("/photos/calculator/") && reqs.push(r.url().split("/").pop()));
    await p.goto(BASE + "/");
    await p.waitForLoadState("networkidle");
    return { ctx, p, reqs };
  }

  const state = (p) =>
    p.evaluate(() => {
      const s = document.querySelector("#due-date");
      const imgs = [...s.querySelectorAll("img")];
      const shown = imgs.find((i) => getComputedStyle(i).opacity === "1");
      const box = imgs[0]?.parentElement.parentElement.getBoundingClientRect() ?? s.querySelector(".aspect-\\[3\\/2\\]").getBoundingClientRect();
      const tag = s.querySelector('svg[role="img"]');
      const tr = tag.getBoundingClientRect();
      const ol = s.querySelector("ol[aria-live]").getBoundingClientRect();
      const birth = [...s.querySelectorAll("ol[aria-live] li")].pop().innerText.replace(/\s+/g, " ");
      return {
        photo: shown ? shown.currentSrc.split("/").pop() : null,
        tagLabel: tag.getAttribute("aria-label"),
        birth,
        box: { x: Math.round(box.x), y: Math.round(box.y + scrollY), w: Math.round(box.width), h: Math.round(box.height) },
        tag: { x: Math.round(tr.x), y: Math.round(tr.y + scrollY), w: Math.round(tr.width), h: Math.round(tr.height) },
        listTop: Math.round(ol.top + scrollY),
        sectionH: Math.round(s.getBoundingClientRect().height),
        contentH: Math.round(s.firstElementChild.firstElementChild.getBoundingClientRect().height),
      };
    });

  const pick = (p, animal) => p.locator("#due-date fieldset label", { hasText: new RegExp(`^${animal}$`) }).click();

  for (const name of Object.keys(sizes)) {
    const { ctx, p, reqs } = await open(name);
    const wide = name === "desktop";
    check(reqs.length === 0, `${name}: no calculator photo with the first screen`, reqs);
    await p.locator("#due-date").scrollIntoViewIfNeeded();
    await p.waitForLoadState("networkidle");
    await p.waitForTimeout(400);
    check(JSON.stringify(reqs) === JSON.stringify([`pig-${wide ? "tall" : "phone"}.webp`]), `${name}: only the pig photo before anyone uses it`, reqs);

    const results = [];
    for (const a of ANIMALS) {
      if (a !== "Pig") await pick(p, a);
      await p.waitForTimeout(1900);
      const s = await state(p);
      results.push({ a, ...s });
      const file = `${a.toLowerCase().replace("cattle", "cattle")}-${wide ? "tall" : "phone"}.webp`;
      check(s.photo === file, `${name}: ${a} shows its photo`, s.photo);
      const tagName = { Pig: "Mama Pig", Goat: "Mama Goat", Sheep: "Mama Sheep", Cattle: "Mama Cow", Rabbit: "Mama Rabbit" }[a];
      check(s.tagLabel.includes(tagName), `${name}: ${a} tag says ${tagName}`, s.tagLabel);
      // Screenshot: on desktop the whole screen with the calculator in it; on phones from the
      // animal buttons down to the end of the list.
      if (wide) {
        await p.evaluate(() => document.querySelector("#due-date").scrollIntoView());
        await p.waitForTimeout(150);
        await p.screenshot({ path: `${OUT}/calc-desktop-${a.toLowerCase()}.png` });
      } else {
        const top = await p.evaluate(() => document.querySelector("#due-date fieldset").getBoundingClientRect().top + scrollY - 16);
        const bottom = await p.evaluate(() => document.querySelector("#due-date ol").getBoundingClientRect().bottom + scrollY + 16);
        const vw = sizes[name].viewport.width;
        await p.screenshot({ path: `${OUT}/calc-${name}-${a.toLowerCase()}.png`, fullPage: true, clip: { x: 0, y: top, width: vw, height: bottom - top } });
      }
    }
    const same = (k) => results.every((r) => JSON.stringify(r[k]) === JSON.stringify(results[0][k]));
    check(same("box") && same("tag") && same("listTop") && same("sectionH"), `${name}: photo, tag, list and page height the same for all five`, results.map((r) => `${r.a} box ${r.box.w}x${r.box.h} list@${r.listTop} section ${r.sectionH}`));
    const r = results[0];
    // The tag hangs over the bottom left corner: it starts left of the photo's middle and ends below it.
    check(r.tag.x < r.box.x + r.box.w / 3 && r.tag.y + r.tag.h > r.box.y + r.box.h && r.tag.y < r.box.y + r.box.h, `${name}: tag over the bottom left corner`, { box: r.box, tag: r.tag });
    console.log(`     ${name}: photo ${r.box.w}x${r.box.h}, tag ${r.tag.w}x${r.tag.h}, list starts ${r.listTop - (r.box.y + r.box.h)}px under the photo`);
    if (wide) check(r.box.h > r.box.w, `${name}: photo slightly tall`, `${r.box.w}x${r.box.h}`);
    else check(r.box.w > r.box.h, `${name}: phone photo short (wider than tall)`, `${r.box.w}x${r.box.h}`);
    if (!wide) {
      const order = await p.evaluate(() => {
        const s = document.querySelector("#due-date");
        const y = (el) => el.getBoundingClientRect().top;
        return [y(s.querySelector("fieldset")), y(s.querySelector('input[type="date"]')), y(s.querySelector("img").closest(".relative")), y(s.querySelector("ol"))];
      });
      check(order.every((v, i) => i === 0 || v > order[i - 1]), `${name}: buttons, date, photo with tag, then list`, order.map(Math.round));
    }
    const all = ANIMALS.map((a) => `${a.toLowerCase()}-${wide ? "tall" : "phone"}.webp`);
    check(all.every((f) => reqs.includes(f)) && reqs.length === 5, `${name}: the other four fetched after first use, each once`, reqs);
    const kb = reqs.map((f) => [f, statSync(new URL(`../../public/photos/calculator/${f}`, import.meta.url)).size / 1024]);
    if (!wide) check(kb.every(([, k]) => k < 60), `${name}: each phone photo under 60 KB`, kb.map(([f, k]) => `${f} ${k.toFixed(1)}`));
    else console.log(`     desktop files: ${kb.map(([f, k]) => `${f} ${k.toFixed(1)} KB`).join(", ")}`);
    await ctx.close();
  }

  // The photo and the date on the tag change in the same frame.
  {
    const { ctx, p } = await open("pixel7");
    await p.locator("#due-date").scrollIntoViewIfNeeded();
    await pick(p, "Goat"); // first use: fetches the rest
    await p.waitForLoadState("networkidle");
    await p.waitForTimeout(500);
    const frames = await p.evaluate(async () => {
      const s = document.querySelector("#due-date");
      const label = [...s.querySelectorAll("fieldset label")].find((l) => l.textContent.trim() === "Rabbit");
      const out = [];
      label.click();
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        const rabbit = [...s.querySelectorAll("img")].find((i) => i.src.includes("rabbit"));
        out.push({ tag: s.querySelector('svg[role="img"]').getAttribute("aria-label").includes("Rabbit"), photo: rabbit.className.includes("opacity-100"), op: Number(getComputedStyle(rabbit).opacity).toFixed(2) });
      }
      return out;
    });
    const tagAt = frames.findIndex((f) => f.tag), photoAt = frames.findIndex((f) => f.photo);
    check(tagAt >= 0 && tagAt === photoAt, "tag and photo switch in the same frame", { tagAt, photoAt });
    const ops = frames.map((f) => f.op);
    check(ops.some((o) => o > 0 && o < 1), "the photo fades in (not a jump)", ops.slice(0, 16).join(" "));
    await ctx.close();
  }

  // A photo that fails: just the tag, nothing moves.
  for (const name of ["pixel7", "desktop"]) {
    const ctx = await b.newContext({ ...sizes[name] });
    const p = await ctx.newPage();
    await p.route("**/photos/calculator/sheep-*", (r) => r.abort());
    await p.goto(BASE + "/"); await p.waitForLoadState("networkidle");
    await p.locator("#due-date").scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
    const before = await state(p);
    await pick(p, "Sheep"); await p.waitForTimeout(1900);
    const after = await state(p);
    const broken = await p.evaluate(() => [...document.querySelectorAll("#due-date img")].filter((i) => getComputedStyle(i).opacity !== "0").length);
    check(after.photo === null && broken === 0 && after.tagLabel.includes("Mama Sheep"), `${name} failed photo: no photo, no broken picture, tag shows the sheep`, after.tagLabel);
    check(after.listTop === before.listTop && after.sectionH === before.sectionH, `${name} failed photo: nothing moves`, { before: before.listTop, after: after.listTop });
    check(Math.abs((after.tag.x + after.tag.w / 2) - (after.box.x + after.box.w / 2)) < 12, `${name} failed photo: tag in the middle, about the size it was`, after.tag);
    await p.screenshot({ path: `${OUT}/calc-failed-${name}.png`, clip: { x: 0, y: after.box.y - 40, width: sizes[name].viewport.width, height: after.box.h + 120 }, fullPage: true });
    await pick(p, "Goat"); await p.waitForTimeout(800);
    check((await state(p)).photo === "goat-" + (name === "desktop" ? "tall" : "phone") + ".webp", `${name}: after a failed one, the next animal's photo shows`);
    await ctx.close();
  }

  // Fits on one laptop screen.
  for (const [w, h] of [[1440, 900], [1366, 768], [1280, 720]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    const p = await ctx.newPage();
    await p.goto(BASE + "/"); await p.waitForLoadState("networkidle");
    const fit = await p.evaluate(() => {
      const s = document.querySelector("#due-date");
      const inner = s.firstElementChild;
      const grid = inner.firstElementChild.getBoundingClientRect();
      const pad = parseFloat(getComputedStyle(inner).paddingTop) + parseFloat(getComputedStyle(inner).paddingBottom);
      return { content: Math.round(grid.height), withPadding: Math.round(grid.height + pad), section: Math.round(s.getBoundingClientRect().height), vh: innerHeight };
    });
    check(fit.section <= h + 1, `laptop ${w}x${h}: calculator fits on one screen`, fit);
    if (w === 1366) {
      await p.evaluate(() => document.querySelector("#due-date").scrollIntoView());
      await p.waitForTimeout(1500);
      await p.screenshot({ path: `${OUT}/calc-laptop-1366x768-pig.png` });
    }
    await ctx.close();
  }

  check(errors.length === 0, "calculator photo: no page errors", errors.slice(0, 3));

}

async function widths() {
  // Every width from 768 to 1280: the page never scrolls sideways (the big ear tag used to
  // push it out around 1024). Checked once settled, then while the tag swings on load and hover.
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await p.goto(BASE); await p.waitForLoadState("networkidle");
  await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(1500); await p.evaluate(() => scrollTo(0, 0));
  const wide = [];
  for (let w = 768; w <= 1280; w++) {
    await p.setViewportSize({ width: w, height: 800 });
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) wide.push(`${w}px: ${over}px`);
  }
  check(wide.length === 0, "768 to 1280px, every width: no sideways scroll", wide.slice(0, 5).join(", ") || "all 513 widths fit");
  await p.context().close();

  const sideways = () => document.documentElement.scrollWidth - innerWidth;
  const tagRight = () => Math.round(document.querySelector("svg[role=img]").getBoundingClientRect().right - innerWidth);
  for (const w of [768, 896, 1024, 1152, 1280]) {
    const s = await (await b.newContext({ viewport: { width: w, height: 800 } })).newPage();
    await s.goto(BASE);
    let over = 0, out = -Infinity;
    const watch = async (ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { over = Math.max(over, await s.evaluate(sideways)); out = Math.max(out, await s.evaluate(tagRight)); await s.waitForTimeout(30); } };
    await watch(2700);
    const box = await s.locator("svg[role=img]").first().boundingBox();
    await s.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await watch(1900);
    check(over <= 0, `${w}px: no sideways scroll while the tag swings`, `${over}px`);
    check(out <= 0, `${w}px: the tag stays inside the window while it swings`, `${out}px past the edge`);
    await s.context().close();
  }
}

/** The footer follows the server's sign-up mode: invite code, SMS code, or closed. */
async function footer() {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await p.goto(`${BASE}/`);
  const text = (await p.locator("footer").innerText()).replace(/\s+/g, " ");
  const page = await p.locator("body").innerText();
  const wa = p.locator("footer a[href^='https://wa.me/']");
  const waHref = (await wa.count()) === 1 ? decodeURIComponent((await wa.getAttribute("href")) ?? "") : "";
  // The closed-mode test server has no SUPPORT_WHATSAPP, so no link there.
  const wantLink = MODE !== "closed";
  check((await wa.count()) === (wantLink ? 1 : 0), `${MODE}: footer has ${wantLink ? "one WhatsApp link" : "no WhatsApp link (no number set)"}`, await wa.count());
  check(!/\bsms\b/i.test(page), `${MODE}: no mention of SMS anywhere`);
  if (MODE === "invite") {
    check(/Signing up needs an invite code\./.test(text), "invite: says signup needs an invite code", text);
    check(/Ask us for one on WhatsApp/.test(text) && /invite code/.test(waHref), "invite: WhatsApp link asks for a code", waHref);
    check(page.includes("(you need an invite code)."), "invite: calculator says you need an invite code");
  } else {
    check(!/invite/i.test(page), `${MODE}: no mention of an invite code anywhere`, (page.match(/[^.\n]*invite[^.\n]*/gi) || []).join(" / "));
    if (wantLink) check(/Need help\? WhatsApp us/.test(text) && /help signing up/.test(waHref), `${MODE}: small "Need help? WhatsApp us" link`, `${text} | ${waHref}`);
  }
  if (MODE === "sms") check(text.includes("We send a code to your phone."), "sms: says we send a code to your phone", text);
  if (MODE === "closed") check(text.includes("Sign-up is closed for now.") && !text.includes("We send a code"), "closed: says sign-up is closed", text);
  await p.locator("footer").screenshot({ path: `${S}/footer-${MODE}.png` });
  await p.context().close();
}

// The full landing checks run in invite mode; the other modes only change the footer.
const parts = MODE === "invite" ? [todayAndCalculator, footer, earTag, widths, sowPhoto, calculatorPhoto] : [footer];
for (const part of parts) {
  console.log(`\n-- ${part.name} --`);
  await part();
}
await b.close();
done();
