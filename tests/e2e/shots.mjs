// Phone screenshots of log in, sign-up and Settings with "Continue with Google" (SMS mode), for
// looking at, not checking: they go to tests/e2e/.output/shot-*.png.
import { chromium } from "playwright";
import { BASE, OUT, connectDb, googleSignIn, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const run = String(Date.now()).slice(-6);
let n = 0;
async function page(opts = {}) {
  const ctx = await newContext(b, { timezoneId: "Africa/Lagos", ...opts }, { ip: `10.48.0.${++n}` });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  return p;
}
async function shot(p, name) {
  await p.waitForLoadState("networkidle");
  await p.screenshot({ path: `${OUT}/shot-${name}.png`, fullPage: true });
  check(true, `shot-${name}.png`);
}

const p = await page();
await p.goto(`${BASE}/login`);
await shot(p, "login");
await p.goto(`${BASE}/signup`);
await shot(p, "signup");

// A phone account: Settings offers Add Google behind the PIN.
await signUp(p, phone("481"), "3579");
await p.goto(`${BASE}/settings`);
await shot(p, "settings-phone-account");
await p.getByRole("button", { name: "Add Google" }).click();
await shot(p, "settings-phone-account-add-google-tapped");

// A Google-only account (in Nigeria): add a phone number; no phone row.
const g = await page();
await googleSignIn(g, { sub: `shot-${run}`, email: "ada.farmer@gmail.com" });
await g.goto(`${BASE}/settings`);
await shot(g, "settings-google-account");
await g.getByRole("button", { name: /Add phone number/ }).click();
await shot(g, "settings-google-account-add-phone-tapped");

// The same account in London: the Nigerian-time note.
const london = await page({ timezoneId: "Europe/London" });
await googleSignIn(london, { sub: `shot-${run}`, email: "ada.farmer@gmail.com" });
await london.goto(`${BASE}/settings`);
await shot(london, "settings-google-account-outside-nigeria");

// Inside WhatsApp on Android.
const wa = await page({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 WhatsApp/2.24.1" });
await wa.goto(`${BASE}/login`);
await shot(wa, "login-inside-whatsapp");

await p.goto(`${BASE}/privacy`);
await p.getByRole("heading", { name: "Who handles it" }).waitFor();
await shot(p, "privacy");

await db.query(`DELETE FROM "User" WHERE "googleSub"=$1`, [`shot-${run}`]);
await b.close();
await db.end();
done();
