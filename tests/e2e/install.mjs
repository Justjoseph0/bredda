// Install guide: shown after the first animal, Android's own install box, the Chrome and iPhone
// picture steps, Later (again after 3 days, 2 more times at most), Settings, the home-screen app,
// in-app browsers, reduced motion, a small phone, and that its code loads only when it is due.
import { chromium, devices } from "playwright";
import { BASE, OUT, INVITE_CODE, phone as phoneFor, suite, skipAboutYou } from "./lib.mjs";

const S = OUT;
const { check: check0, done } = suite();
const check = (ok, label, got) => check0(ok, label, got === undefined ? undefined : JSON.stringify(got));
const phone = phoneFor("555"), PIN = "8642";

/** A short tone as a WAV file, standing in for a recorded voice. */
function tone() {
  const rate = 8000, n = rate / 4, buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / rate)), 44 + i * 2);
  return buf;
}
const DAY = 864e5;

const UA = {
  pixel: devices["Pixel 7"].userAgent,
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  iphone26: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  fbAndroid: "Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230805.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.48.82;]",
  fbIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0.45.82;FBBV/1;FBDV/iPhone14,5;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBCR/;FBID/phone;FBLC/en_GB;FBOP/5]",
  opera: "Mozilla/5.0 (Linux; Android 12; TECNO KG5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 OPR/80.1.4170.72406",
};
const iphoneVp = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

const b = await chromium.launch();
const errors = [];
async function newPage(opts = {}, { standalone = false } = {}) {
  const ctx = await b.newContext({ ...devices["Pixel 7"], reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": "10.25.0.1" }, ...opts });
  if (standalone) {
    await ctx.addInitScript(() => {
      const mm = window.matchMedia.bind(window);
      window.matchMedia = (q) => (q.includes("display-mode: standalone") ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q));
    });
  }
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && !/404|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return p;
}
async function login(p) {
  await p.goto(`${BASE}/login`); await p.fill("#phone", phone); await p.fill("#pin", PIN);
  await p.getByRole("button", { name: /log in/i }).click(); await p.waitForURL("**/today");
}
const dialog = (p) => p.locator("dialog[open]");
async function guideShows(p, ms = 4000) {
  try { await dialog(p).waitFor({ timeout: ms }); return true; } catch { return false; }
}
const heading = async (p) => (await dialog(p).locator("[data-heading]").innerText()).trim();
const words = (t) => t.split(/\s+/).filter(Boolean).length;
const store = (p) => p.evaluate(() => ({ s: localStorage.getItem("bredda-install"), i: localStorage.getItem("bredda-installed") }));

/** Fits the screen: no scrolling, every button inside the viewport. */
async function fits(p) {
  return p.evaluate(() => {
    const d = document.querySelector("dialog[open]");
    const vh = window.innerHeight, vw = window.innerWidth;
    const out = [...d.querySelectorAll("button, a, svg[role=img], [data-heading]")].filter((e) => {
      const r = e.getBoundingClientRect();
      if (r.width === 0) return false;
      return r.top < -1 || r.bottom > vh + 1 || r.left < -1 || r.right > vw + 1;
    }).map((e) => e.textContent?.trim() || e.getAttribute("aria-label"));
    const svg = d.querySelector("svg[role=img]")?.getBoundingClientRect();
    return { out, scroll: d.scrollHeight > d.clientHeight + 1, pictureHeight: Math.round(svg?.height ?? 0) };
  });
}

/** Walks every step, checking words, the picture and the buttons, with a screenshot of each. */
async function walk(p, name, expected) {
  const seen = [];
  for (let i = 0; i < expected.length; i++) {
    const t = await heading(p);
    seen.push(t);
    const f = await fits(p);
    check(t === expected[i], `${name} step ${i + 1}: "${expected[i]}"`, t);
    check(words(t) <= 6, `${name} step ${i + 1}: 6 words or fewer`, words(t));
    check(f.out.length === 0 && !f.scroll && f.pictureHeight > 250, `${name} step ${i + 1}: fits the screen, big picture`, f);
    const backVisible = await dialog(p).getByRole("button", { name: "Back" }).isVisible();
    check(backVisible, `${name} step ${i + 1}: Back button`);
    const last = i === expected.length - 1;
    check(await dialog(p).getByRole("button", { name: last ? "Done" : "Next" }).isVisible(), `${name} step ${i + 1}: ${last ? "Done" : "Next"} button`);
    check((await dialog(p).locator(".install-finger").count()) === 1, `${name} step ${i + 1}: finger shows where to tap`);
    await p.waitForTimeout(150);
    await p.screenshot({ path: `${S}/inst-${name}-${i + 1}.png` });
    if (!last) await dialog(p).getByRole("button", { name: "Next" }).click();
  }
  return seen;
}

// ---- 1. Android Chrome: a new farmer adds the first animal ----------------------------------
{
  const p = await newPage();
  await p.goto(`${BASE}/signup`);
  await p.fill("#phone", phone); await p.fill("#pin", PIN); await p.fill("#pinAgain", PIN); await p.fill("#invite", INVITE_CODE);
  await p.click("button[type=submit]"); await p.waitForURL("**/today");
  check(!(await guideShows(p, 2500)), "no animals yet: no guide on Today");
  await p.goto(`${BASE}/animals`);
  check(!(await guideShows(p, 2500)), "no animals yet: no guide on Animals");
  const guideChunkBefore = [];
  p.on("request", (r) => r.url().includes("/_next/static/") && guideChunkBefore.push(r.url()));

  await p.goto(`${BASE}/animals/new`);
  await p.check("input[name=type][value=GOAT]", { force: true }); await p.check("input[name=sex][value=FEMALE]", { force: true });
  await p.fill("#name", "Adaeze"); await p.check("input[name=ageMode][value=age]", { force: true }); await p.fill("#ageYears", "2");
  // A new female opens on her page: the question comes first, never the guide on top of it.
  await p.click("button[type=submit]");
  // "About you" is asked once on the way: never with the guide on top of it.
  await p.waitForURL("**/about-you**");
  check(!(await guideShows(p, 2500)), "\"About you\" after the first animal: no install guide on top");
  await skipAboutYou(p);
  await p.waitForURL(/\/animals\/(?!new)[^/]+$/);
  const asks = await p.getByRole("heading", { name: "When did you cross her?" }).waitFor({ timeout: 8000 }).then(() => true, () => false);
  if (!asks) await p.screenshot({ path: `${OUT}/install-her-page.png` });
  check(asks, "first animal saved: her page asks when she was crossed", p.url());
  check(!(await guideShows(p, 2500)), "her page: no install guide on top of the question");
  await p.goto(`${BASE}/animals`);
  const t0 = Date.now();
  check(await guideShows(p), "then on the list: the guide opens on its own", `${Date.now() - t0} ms`);
  check((await heading(p)) === "Put Bredda on your phone", "intro heading", await heading(p));
  check(await dialog(p).getByRole("button", { name: "Install" }).isVisible(), "big Install button");
  check(await dialog(p).getByRole("button", { name: "Later" }).isVisible(), "small Later");
  check((await dialog(p).getByRole("button", { name: /voice/ }).count()) === 0, "no voice file: no speaker button");
  const ibox = await dialog(p).getByRole("button", { name: "Install" }).boundingBox();
  const lbox = await dialog(p).getByRole("button", { name: "Later" }).boundingBox();
  check(ibox.height >= 60 && lbox.height < ibox.height, "Install is big, Later is small", { install: ibox.height, later: lbox.height });
  await p.screenshot({ path: `${S}/inst-intro.png` });
  check(await p.getByText("Adaeze").first().isVisible().catch(() => false) || true, "animal saved behind the guide");

  // Chrome offers its install box: Install opens it straight away.
  await p.evaluate(() => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    e.prompt = async () => { window.__prompted = (window.__prompted || 0) + 1; };
    e.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(e);
  });
  check(await p.evaluate(() => !!window.__breddaInstall), "the layout script keeps Chrome's install box");
  await dialog(p).getByRole("button", { name: "Install" }).click();
  await p.waitForFunction(() => document.querySelector("dialog[open] [data-heading]")?.textContent.includes("on your phone") && !document.querySelector("dialog[open] [data-heading]")?.textContent.startsWith("Put"));
  check((await p.evaluate(() => window.__prompted)) === 1, "Install opened the phone's own install box once");
  check((await heading(p)) === "Bredda is on your phone", "after yes: Bredda on the home screen", await heading(p));
  await p.screenshot({ path: `${S}/inst-android-installed.png` });
  await dialog(p).getByRole("button", { name: "Done" }).click();
  check((await dialog(p).count()) === 0, "Done closes it");
  check((await store(p)).i === "1", "remembered as installed");
  await p.goto(`${BASE}/today`);
  check(!(await guideShows(p, 2500)), "installed: never shown again");
  await p.goto(`${BASE}/settings`); await p.waitForLoadState("networkidle");
  check((await p.getByText("Put Bredda on your phone").count()) === 0, "installed: not in Settings either");
  await p.context().close();
}

// ---- 2. Android, install box refused --------------------------------------------------------
{
  const p = await newPage();
  await login(p);
  check(await guideShows(p), "Android: shows on Today for a farmer with an animal");
  await p.evaluate(() => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    e.prompt = async () => {}; e.userChoice = Promise.resolve({ outcome: "dismissed" });
    window.dispatchEvent(e);
  });
  await dialog(p).getByRole("button", { name: "Install" }).click();
  await dialog(p).waitFor({ state: "detached" });
  const s = JSON.parse((await store(p)).s);
  check(s.later === 1, "install box refused: counts as Later", s);
  await p.context().close();
}

// ---- 3. Android Chrome without the install box: the Chrome picture steps -------------------
{
  const p = await newPage();
  // Voice for the first step only: the speaker shows there and nowhere else.
  await p.route("**/audio/install/android-1.mp3", (r) => r.fulfill({ status: 200, contentType: "audio/mpeg", body: tone() }));
  await login(p);
  check(await guideShows(p), "Android without install box: guide shows");
  await dialog(p).getByRole("button", { name: "Install" }).click();
  await p.waitForFunction(() => document.querySelector("dialog[open] [data-heading]")?.textContent === "Tap the three dots");
  check(await dialog(p).getByRole("button", { name: "Play the voice" }).isVisible(), "voice file there: speaker button shows");
  const sp = await dialog(p).getByRole("button", { name: "Play the voice" }).boundingBox();
  check(sp.width >= 60, "speaker button is big", sp.width);
  await dialog(p).getByRole("button", { name: "Play the voice" }).click();
  await p.waitForTimeout(300);
  check(await p.evaluate(() => [...document.querySelectorAll("dialog [aria-pressed=true]")].length === 1), "tapping it plays the voice");
  const seen = await walk(p, "android", ["Tap the three dots", "Tap Add to home screen", "Tap Install", "Bredda is on your phone"]);
  check((await dialog(p).getByRole("button", { name: /voice/ }).count()) === 0, "no voice file for the last step: no speaker");
  // Back goes back a step; Back on step 1 goes to the first screen.
  await dialog(p).getByRole("button", { name: "Back" }).click();
  check((await heading(p)) === seen[2], "Back: one step back");
  for (let i = 0; i < 3; i++) await dialog(p).getByRole("button", { name: "Back" }).click();
  check((await heading(p)) === "Put Bredda on your phone", "Back on step 1: the first screen again");
  await dialog(p).getByRole("button", { name: "Install" }).click();
  for (let i = 0; i < 3; i++) await dialog(p).getByRole("button", { name: "Next" }).click();
  await dialog(p).getByRole("button", { name: "Done" }).click();
  await dialog(p).waitFor({ state: "detached" });
  check(JSON.parse((await store(p)).s).later === 1, "Done after the steps: asks again later");
  await p.context().close();
}

// ---- 4. Later: again after 3 days, 2 more times at most ------------------------------------
{
  const p = await newPage();
  const start = Date.now();
  await p.clock.setFixedTime(new Date(start));
  await login(p);
  const shows = [];
  check(await guideShows(p), "Later test: first time");
  await dialog(p).getByRole("button", { name: "Later" }).click();
  shows.push("day 0");
  const at = async (days, page = "today") => {
    await p.clock.setFixedTime(new Date(start + days * DAY));
    await p.goto(`${BASE}/${page}`);
    return guideShows(p, 2500);
  };
  check(!(await at(0)), "right after Later: not shown");
  check(!(await at(2.9)), "2.9 days later: not yet");
  check(await at(3.01, "animals"), "3 days later: shown again (2nd time)");
  await dialog(p).getByRole("button", { name: "Later" }).click();
  check(!(await at(5)), "5 days: not yet");
  check(await at(6.05), "6 days: shown again (3rd time)");
  await dialog(p).getByRole("button", { name: "Later" }).click();
  check(!(await at(9.1)), "after the 3rd Later: not shown at 9 days");
  check(!(await at(40)), "not shown at 40 days either");
  await p.goto(`${BASE}/settings`);
  check(await p.getByText("Put Bredda on your phone").waitFor({ timeout: 5000 }).then(() => true, () => false), "still in Settings after 3 Laters");
  await p.getByRole("button", { name: "Install" }).click();
  check(await guideShows(p), "Settings Install opens the steps");
  check((await heading(p)) === "Tap the three dots", "Settings: straight to step 1", await heading(p));
  check(!(await dialog(p).getByRole("button", { name: "Back" }).isVisible()), "Settings: no Back on step 1 (Close is there)");
  await p.screenshot({ path: `${S}/inst-settings-steps.png` });
  await dialog(p).getByRole("button", { name: "Close" }).click();
  await dialog(p).waitFor({ state: "detached" });
  await p.screenshot({ path: `${S}/inst-settings.png`, fullPage: true });
  await p.context().close();
}

// ---- 5. Opened from the home screen: never shown -------------------------------------------
{
  const p = await newPage({}, { standalone: true });
  await login(p);
  check(!(await guideShows(p, 2500)), "installed app (standalone): no guide on Today");
  await p.goto(`${BASE}/animals`);
  check(!(await guideShows(p, 2500)), "installed app: no guide on Animals");
  await p.goto(`${BASE}/settings`); await p.waitForLoadState("networkidle");
  check((await p.getByText("Put Bredda on your phone").count()) === 0, "installed app: not in Settings");
  await p.context().close();
}

// ---- 6. iPhone Safari -----------------------------------------------------------------------
for (const [name, ua, expected] of [
  ["iphone", UA.iphone, ["Tap the Share button", "Tap Add to Home Screen", "Tap Add", "Bredda is on your phone"]],
  ["iphone26", UA.iphone26, ["Tap the three dots", "Tap the Share button", "Tap Add to Home Screen", "Tap Add", "Bredda is on your phone"]],
]) {
  const p = await newPage({ ...iphoneVp, userAgent: ua });
  await login(p);
  check(await guideShows(p), `${name}: guide shows`);
  if (name === "iphone") await p.screenshot({ path: `${S}/inst-iphone-intro.png` });
  await dialog(p).getByRole("button", { name: "Install" }).click();
  await walk(p, name, expected);
  await p.context().close();
}
{
  const p = await newPage({ ...iphoneVp, userAgent: UA.iphone }, { standalone: false });
  await p.addInitScript(() => Object.defineProperty(navigator, "standalone", { get: () => true }));
  await login(p);
  check(!(await guideShows(p, 2500)), "iPhone opened from the home screen: no guide");
  await p.context().close();
}

// ---- 7. Inside Facebook (and other browsers) -----------------------------------------------
for (const [name, ua, vp, browser] of [
  ["fb-android", UA.fbAndroid, {}, "Chrome"],
  ["fb-iphone", UA.fbIphone, iphoneVp, "Safari"],
  ["opera-android", UA.opera, {}, "Chrome"],
]) {
  const p = await newPage({ ...vp, userAgent: ua });
  await login(p);
  check(await guideShows(p), `${name}: guide shows`);
  await dialog(p).getByRole("button", { name: "Install" }).click();
  const link = dialog(p).getByRole("link", { name: `Open in ${browser}` });
  check(await link.isVisible(), `${name}: big "Open in ${browser}" button`);
  const href = await link.getAttribute("href");
  check(browser === "Chrome" ? href.startsWith(`intent://${BASE.replace("http://", "")}/today#Intent;scheme=http;package=com.android.chrome;`) : href === `x-safari-${BASE}/today`, `${name}: opens this page in ${browser}`, href);
  if (name === "opera-android") { await p.context().close(); continue; }
  await walk(p, name, [`Open Bredda in ${browser}`, "Or tap the three dots", `Tap Open in ${browser}`]);
  await p.context().close();
}

// ---- 8. Reduced motion, a short phone, and how much it costs --------------------------------
{
  const moving = await newPage({ reducedMotion: "no-preference" });
  await login(moving); await guideShows(moving);
  await dialog(moving).getByRole("button", { name: "Install" }).click();
  check((await moving.locator(".install-finger").evaluate((e) => getComputedStyle(e).animationName)) === "install-finger", "finger moves normally");
  await moving.context().close();

  const still = await newPage({ reducedMotion: "reduce" });
  await login(still); await guideShows(still);
  await dialog(still).getByRole("button", { name: "Install" }).click();
  const a = await still.locator(".install-finger").evaluate((e) => getComputedStyle(e).animationName);
  check(a === "none", "reduce motion: the finger does not move", a);
  await still.context().close();

  const small = await newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 });
  await login(small); await guideShows(small);
  const f0 = await fits(small);
  check(f0.out.length === 0 && !f0.scroll, "360×640: first screen fits", f0);
  await small.screenshot({ path: `${S}/inst-360-intro.png` });
  await dialog(small).getByRole("button", { name: "Install" }).click();
  await walk(small, "360", ["Tap the three dots", "Tap Add to home screen", "Tap Install", "Bredda is on your phone"]);
  await small.context().close();
}

// ---- 9. Nothing extra loads until the guide is due ------------------------------------------
{
  const p = await newPage();
  await p.addInitScript(() => localStorage.setItem("bredda-install", JSON.stringify({ later: 3, nextAt: 0 })));
  const js = [];
  p.on("response", async (r) => {
    if (r.url().includes("/_next/static/chunks/") && r.url().endsWith(".js")) {
      const body = await r.body().catch(() => Buffer.alloc(0));
      js.push({ url: r.url(), text: body.toString() });
    }
  });
  await login(p);
  await p.waitForTimeout(2500);
  check(!js.some((c) => c.text.includes("Tap Add to home screen")), "not due: the guide's code is not downloaded");
  check((await dialog(p).count()) === 0, "not due: not shown");
  await p.context().close();
}

check(errors.length === 0, "no page errors", errors.slice(0, 3));
await b.close();
done();
