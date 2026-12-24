// The admin (/admin), part 1: Google sign-in for allowed staff only, "not found" (a real 404) for
// everyone else, signing in again before risky actions, the History nobody can change, and the
// layout on a laptop and a phone. Fake staff, fake farmers and the fake Google only.
import { chromium } from "playwright";
import { copyFileSync, mkdirSync } from "node:fs";
import { BASE, GOOGLE, OUT, adminSignIn, connectDb, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const SHOTS = new URL("../../photo-options/shots/", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const LAPTOP = { viewport: { width: 1366, height: 900 } };
const PHONE = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const OWNER = { sub: "google-owner-1", email: "owner@bredda.test" };
const SUPPORT = { sub: "google-support-1", email: "support@bredda.test" };

async function shot(page, name, fullPage = false) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
  copyFileSync(`${OUT}/${name}.png`, `${SHOTS}/${name}.png`);
}
const status = async (page, path) => (await page.goto(`${BASE}${path}`)).status();
const notFoundShown = async (page) => (await page.getByText("Page not found").count()) === 1;
const sessionsOf = async (email) =>
  Number((await db.query(`SELECT count(*) n FROM "AdminSession" s JOIN "Staff" st ON st.id=s."staffId" WHERE st.email=$1`, [email])).rows[0].n);
const history = async () => (await db.query(`SELECT "staffEmail", action FROM "AdminAudit" ORDER BY at, id`)).rows.map((r) => `${r.staffEmail}:${r.action}`);
const googleMode = (q) => fetch(`${GOOGLE}/_mode?${q}`, { method: "POST" });

// ---- Nobody else: visitors, farmers, other Google accounts ----
{
  const ctx = await newContext(b, LAPTOP);
  const p = await ctx.newPage();
  const codes = [];
  for (const path of ["/admin", "/admin/history", "/admin/team", "/admin/farmers", "/admin/anything"]) codes.push(await status(p, path));
  check(codes.every((c) => c === 404) && (await notFoundShown(p)), "a visitor: every /admin page is a 404 \"Page not found\"", codes);
  await p.goto(`${BASE}/admin`);
  const adminText = await p.locator("body").innerText();
  await p.goto(`${BASE}/no-such-page-at-all`);
  const otherText = await p.locator("body").innerText();
  check(adminText === otherText, "/admin looks exactly like any wrong address", adminText.slice(0, 80));

  await signUp(p, phone("701"), "4321");
  check((await status(p, "/admin")) === 404 && (await notFoundShown(p)), "a logged-in farmer: 404");

  await adminSignIn(p, { sub: "google-stranger", email: "stranger@gmail.com" });
  check((await status(p, "/admin")) === 404 && (await sessionsOf("stranger@gmail.com")) === 0, "Google account not on the list: 404, no admin login");
  check((await db.query(`SELECT count(*) n FROM "Staff" WHERE email='stranger@gmail.com'`)).rows[0].n === "0", "…and nothing saved about them");

  await adminSignIn(p, { ...OWNER, verified: false });
  check((await status(p, "/admin")) === 404 && (await sessionsOf(OWNER.email)) === 0, "the owner's email, not verified by Google: 404");

  const r = await fetch(`${BASE}/api/admin/google/start?step=reauth&back=/admin`, { redirect: "manual" });
  check(r.status === 404, "sign in again without an admin login: 404", r.status);
  await ctx.close();
}

// ---- The owner ----
const ownerCtx = await newContext(b, LAPTOP);
const op = await ownerCtx.newPage();
op.setDefaultTimeout(15000);
await adminSignIn(op, OWNER);
check(new URL(op.url()).pathname === "/admin" && (await op.getByRole("heading", { name: "Overview", level: 1 }).count()) === 1, "owner signs in with Google: Overview");
const staffRow = (await db.query(`SELECT role, "googleSub" FROM "Staff" WHERE email=$1`, [OWNER.email])).rows[0];
check(staffRow?.role === "OWNER" && staffRow?.googleSub === OWNER.sub, "owner from ADMIN_OWNER_EMAILS: saved as owner, with their Google ID", staffRow);
const res = await op.goto(`${BASE}/admin`);
check(res.headers()["cache-control"]?.includes("no-store") && res.headers()["x-robots-tag"] === "noindex", "admin pages: never cached, never indexed", res.headers()["cache-control"]);
await op.getByRole("complementary").getByRole("link", { name: "History" }).waitFor();
check((await op.getByRole("complementary").getByRole("link", { name: "Team" }).count()) === 0, "menu: History (Team comes in part 7)");
await op.goto(`${BASE}/today`);
await op.waitForLoadState("networkidle");
check(new URL(op.url()).pathname === "/login" || (await op.getByRole("heading", { name: "Today" }).count()) === 0, "an admin login is not a farmer login", op.url());
await op.goto(`${BASE}/admin`);

// Someone else's Google account with the owner's email (renamed or reused): refused.
{
  const ctx = await newContext(b, LAPTOP);
  const p = await ctx.newPage();
  await adminSignIn(p, { sub: "google-impostor", email: OWNER.email });
  check((await status(p, "/admin")) === 404 && (await sessionsOf(OWNER.email)) === 1, "the owner's email on another Google account: 404");
  await ctx.close();
}

// Signing in again (before deleting an account or messaging everyone).
{
  const before = (await db.query(`SELECT "reauthAt" FROM "AdminSession" s JOIN "Staff" st ON st.id=s."staffId" WHERE st.email=$1`, [OWNER.email])).rows[0].reauthAt;
  await op.waitForTimeout(1100);
  await adminSignIn(op, OWNER, "/api/admin/google/start?step=reauth&back=/admin/history");
  const asked = (await (await fetch(`${GOOGLE}/_auths`)).json()).at(-1);
  check(asked.prompt === "login" && asked.max_age === "0", "sign in again: Google must ask for the password", { prompt: asked.prompt, max_age: asked.max_age });
  const after = (await db.query(`SELECT "reauthAt" FROM "AdminSession" s JOIN "Staff" st ON st.id=s."staffId" WHERE st.email=$1`, [OWNER.email])).rows[0].reauthAt;
  check(new URL(op.url()).pathname === "/admin/history" && after > before, "signed in again: back on the page, time saved", { url: op.url() });

  await googleMode("tamper=oldauth");
  await adminSignIn(op, OWNER, "/api/admin/google/start?step=reauth&back=/admin");
  await googleMode("tamper=");
  const stale = (await db.query(`SELECT "reauthAt" FROM "AdminSession" s JOIN "Staff" st ON st.id=s."staffId" WHERE st.email=$1`, [OWNER.email])).rows[0].reauthAt;
  check(String(stale) === String(after), "a password typed an hour ago does not count");

  await adminSignIn(op, OWNER, `/api/admin/google/start?step=reauth&back=${encodeURIComponent("https://evil.example/x")}`);
  check(new URL(op.url()).origin === new URL(BASE).origin && new URL(op.url()).pathname === "/admin", "sign in again never goes back to another site", op.url());
}

// ---- Support staff ----
await db.query(`INSERT INTO "Staff" (id, email, role, "addedByEmail") VALUES ('e2e_staff_support', $1, 'SUPPORT', $2)`, [SUPPORT.email, OWNER.email]);
const supCtx = await newContext(b, PHONE);
const sp = await supCtx.newPage();
sp.setDefaultTimeout(15000);
await adminSignIn(sp, SUPPORT);
check(new URL(sp.url()).pathname === "/admin" && (await sp.getByText("Page not found").count()) === 0, "support signs in: Overview");
await sp.getByRole("button", { name: "Menu" }).click();
const menu = await sp.getByRole("navigation", { name: "Admin" }).innerText();
check(menu.includes("History") && !menu.includes("Team") && menu.includes("Support"), "support's menu: no Team; says Support", menu.replace(/\n+/g, " | "));
await shot(sp, "admin-phone-menu");
check((await status(sp, "/admin/team")) === 404, "support opening Team: 404");

// Removed staff lose access at once, on the login they already have.
await db.query(`UPDATE "Staff" SET "removedAt"=now() WHERE email=$1`, [SUPPORT.email]);
check((await status(sp, "/admin")) === 404, "support removed: 404 at once");
await db.query(`UPDATE "Staff" SET "removedAt"=NULL WHERE email=$1`, [SUPPORT.email]);
check((await status(sp, "/admin")) === 200, "added back: in again");
await db.query(`UPDATE "AdminSession" SET "expiresAt"=now() - interval '1 minute' WHERE "staffId"='e2e_staff_support'`);
check((await status(sp, "/admin")) === 404, "admin login after 12 hours: 404");
await adminSignIn(sp, SUPPORT);

// ---- History ----
await op.goto(`${BASE}/admin/history`);
const h = await history();
check(h.includes(`${OWNER.email}:signed_in`) && h.includes(`${OWNER.email}:signed_in_again`) && h.includes(`${SUPPORT.email}:signed_in`), "History records sign-ins and signing in again", h);
const listed = await op.getByRole("list", { name: "History" }).innerText();
check(listed.includes("Signed in again") && listed.includes(SUPPORT.email), "History page lists them, newest first", listed.slice(0, 160).replace(/\n+/g, " | "));
await op.selectOption("select[name=who]", SUPPORT.email);
await op.getByRole("button", { name: "Show" }).click();
await op.waitForURL(/who=/);
const filtered = await op.getByRole("list", { name: "History" }).innerText();
check(filtered.includes(SUPPORT.email) && !filtered.includes(OWNER.email), "filter by person");
await op.goto(`${BASE}/admin/history`);
await shot(op, "admin-laptop-history");
// A very long email (no natural break points) must wrap, not widen the page, on a 360px phone.
const LONG = "adaeze.okonkwo-farmsupport.team.lagos.northwest@bredda-agricultural-services.test";
await db.query(
  `INSERT INTO "AdminAudit" (id, at, "staffEmail", "staffRole", action, "farmerLabel", details) VALUES
   ('e2e_audit_long', now(), $1, 'SUPPORT', 'signed_in', 'Mama Chinonso Livestock Farm (0803 ••• 4567)', 'A long note to see that wrapping works on a small phone screen')`,
  [LONG],
);
await sp.goto(`${BASE}/admin/history`);
await sp.getByRole("list", { name: "History" }).getByText(LONG).waitFor();
const widths = await sp.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
check(widths[0] <= widths[1], "phone History at 360px: a long email wraps, nothing sticks out", widths);
await shot(sp, "admin-phone-history", true);

const refused = [];
for (const sql of [`UPDATE "AdminAudit" SET action='x'`, `DELETE FROM "AdminAudit"`, `TRUNCATE "AdminAudit"`]) {
  refused.push(await db.query(sql).then(() => "allowed", (e) => (/cannot be changed/.test(e.message) ? "refused" : e.message)));
}
check(refused.every((r) => r === "refused"), "History: the database refuses update, delete and truncate", refused);


// ---- Sign out ----
await op.getByRole("complementary").getByRole("button", { name: "Sign out" }).click();
await op.waitForURL((u) => !u.pathname.startsWith("/admin"));
check((await status(op, "/admin")) === 404 && (await history()).includes(`${OWNER.email}:signed_out`), "sign out: 404 again, and it is in the History");

await b.close();
await db.end();
done();
