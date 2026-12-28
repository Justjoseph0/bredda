// Messages from the admin: live counts (phones and farmers apart), "Send to me first", Check and
// send with SEND typed, a group, one farmer, everyone (owner, fresh sign-in, one a day), with the
// 7am reminders, Cancel; the numbers (phones sent and shown, tapped, in Bredda and read); and the
// farmer's side: the bell, the Today banner (Open, Close) and Messages. Fake farmers only.
import { chromium } from "playwright";
import { copyFileSync, mkdirSync } from "node:fs";
import { BASE, OUT, SMALL_PHONE, adminSignIn, connectDb, makeAnimal, makeFarmer, makePhone, newContext, openPush, phone, pushMessages, runCron, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const SHOTS = new URL("../../photo-options/shots/", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
async function shot(page, name, full = true) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
  copyFileSync(`${OUT}/${name}.png`, `${SHOTS}/${name}.png`);
}
const OWNER = { sub: "google-owner-1", email: "owner@bredda.test" };
const STATE = "Ekiti";
const inbox = async (ph) => (await pushMessages()).filter((m) => m.path === ph.path).map((m) => openPush(ph.keys, m.body));
const row = (p, title) => p.locator(`tr[data-message="${title}"]`).first();
const setState = (userId, state) => db.query(`UPDATE "User" SET state=$2, name=$3 WHERE id=$1`, [userId, state, null]);

// ---- Fake farmers ----
const withPhone = await makeFarmer(db, "+2348039990001");
const withPhoneDevice = await makePhone(db, withPhone);
await makeAnimal(db, withPhone.userId, { name: "Gigi", type: "GOAT" });
await setState(withPhone.userId, STATE);
const kano = await makeFarmer(db, "+2348039990002"); // same animal, another state: not in the group
const kanoDevice = await makePhone(db, kano);
await makeAnimal(db, kano.userId, { name: "Kano Goat", type: "GOAT" });
await setState(kano.userId, "Kano");
const blocked = await makeFarmer(db, "+2348039990003");
const blockedDevice = await makePhone(db, blocked);
await makeAnimal(db, blocked.userId, { name: "Blocked Goat", type: "GOAT" });
await setState(blocked.userId, STATE);
await db.query(`UPDATE "User" SET "blockedAt"=now(), "blockedReason"='test' WHERE id=$1`, [blocked.userId]);
// The owner's own account (ADMIN_TEST_ACCOUNTS in run.mjs): "Send to me first" goes here.
let own = (await db.query(`SELECT id FROM "User" WHERE phone='+2348070000099'`)).rows[0];
const ownFarmer = own ? { userId: own.id, sessionId: (await db.query(`INSERT INTO "Session" (id, "tokenHash", "userId", "expiresAt") VALUES ('e2e_session_own_msg', 'e2e_token_own_msg', $1, now() + interval '300 days') RETURNING id`, [own.id])).rows[0].id } : await makeFarmer(db, "+2348070000099");
const ownDevice = await makePhone(db, ownFarmer);

// A farmer in the group without a phone for reminders, who uses Bredda in the browser.
const fctx = await newContext(b, SMALL_PHONE, { ip: "10.81.0.1" });
const fp = await fctx.newPage();
const noPhoneNumber = phone("781");
await signUp(fp, noPhoneNumber, "2580");
const noPhone = (await db.query(`SELECT id FROM "User" WHERE phone=$1`, [`+234${noPhoneNumber.replace(/\D/g, "").slice(1)}`])).rows[0].id;
await makeAnimal(db, noPhone, { name: "Nana", type: "GOAT" });
await setState(noPhone, STATE);

// ---- The owner writes a message ----
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
await adminSignIn(p, OWNER);
await p.goto(`${BASE}/admin/messages`);
await p.getByRole("heading", { level: 1, name: "Messages" }).waitFor();
check((await p.locator('nav[aria-label="Admin"] a[href="/admin/messages"]').count()) >= 1, "menu: Messages");
// A group with no filter would be everyone: a filter must be chosen.
await p.fill("#m-title", "No filter");
await p.fill("#m-text", "This must not go out.");
await p.getByText("Choose at least one: an animal, a state or Not active.").waitFor();
check(await p.getByRole("button", { name: "Check and send" }).isDisabled(), "a group with no filter: Check and send stays off");
await p.selectOption("#m-type", "GOAT");
await p.selectOption("#m-state", STATE);
check((await p.getByText("Choose at least one: an animal, a state or Not active.").count()) === 0, "a filter chosen: the hint goes");
const counts = p.locator("[data-counts]");
await counts.filter({ hasText: /(^|\s)2 farmers see/ }).waitFor();
check((await counts.innerText()).includes("2 farmers see it in Bredda · 1 phone on 1 farmer gets a notification"), "counts: farmers in Bredda and phones apart; blocked and Kano left out", await counts.innerText());
await p.fill("#m-title", "Goat vaccines");
await p.fill("#m-text", "The vet visits Ado-Ekiti on Thursday. Bring your goats at 8am.");
await p.selectOption("#m-opens", "/animals");
check((await p.getByRole("complementary", { name: "Phone preview" }).innerText()).includes("Goat vaccines"), "the phone preview follows the typing");

// Send to me first.
const before = (await pushMessages()).length;
await p.getByRole("button", { name: "Send to me first" }).click();
// Earlier suites may have given the same account more phones: all of them, and only them, get it.
const ownPhones = (await db.query(`SELECT count(*)::int n FROM "PushSubscription" s JOIN "Session" se ON se.id=s."sessionId" WHERE s."userId"=$1 AND se."expiresAt" > now()`, [ownFarmer.userId])).rows[0].n;
await p.getByText(new RegExp(`Sent to your phone \\(${ownPhones} phones?\\)`)).waitFor();
const mine = await inbox(ownDevice);
check(mine.some((m) => m.title === "Goat vaccines" && m.url === "/animals" && /^bredda-message-/.test(m.tag)), "Send to me first: my own phone got it, opening My animals", mine.map((m) => m.title));
check((await pushMessages()).length === before + ownPhones, "Send to me first: only my own phones got it", { got: (await pushMessages()).length - before, ownPhones });
await p.getByRole("cell", { name: /Goat vaccines/ }).first().waitFor();
check((await row(p, "Goat vaccines").innerText()).includes("Test to you"), "the test is listed as Test to you");

// Check and send.
await p.getByRole("button", { name: "Check and send" }).click();
const confirm = p.getByRole("region", { name: /2 farmers will get/ });
await confirm.waitFor();
check((await confirm.innerText()).includes("Goats · Ekiti · goes out now"), "check: says who it is for", await confirm.innerText());
check((await confirm.innerText()).includes("1 phone gets a notification · all 2 farmers see it inside Bredda") && (await confirm.innerText()).includes("You sent this to yourself first."), "check: the numbers, and that it was tested", await confirm.innerText());
const sendBtn = confirm.getByRole("button", { name: "Send to 2 farmers" });
check(await sendBtn.isDisabled(), "Send stays off until SEND is typed");
await confirm.getByLabel("Type SEND to send it").fill("send");
check(await sendBtn.isDisabled(), "lower-case send is not SEND");
await confirm.getByLabel("Type SEND to send it").fill("SEND");
await shot(p, "admin-messages-check-laptop", false);
await sendBtn.click();
await p.getByText(/Sent: 2 farmers see it in Bredda, 1 phone got it/).waitFor();
const got = await inbox(withPhoneDevice);
check(got.length === 1 && got[0].title === "Goat vaccines" && got[0].body.startsWith("The vet visits"), "the farmer with a phone got the notification", got);
check((await inbox(kanoDevice)).length === 0 && (await inbox(blockedDevice)).length === 0, "Kano and the blocked farmer got nothing");
const copies = (await db.query(`SELECT f."userId" FROM "FarmerMessage" f JOIN "AdminMessage" m ON m.id=f."messageId" WHERE m.title='Goat vaccines' AND m.audience='GROUP'`)).rows.map((r) => r.userId).sort();
check(JSON.stringify(copies) === JSON.stringify([withPhone.userId, noPhone].sort()), "inside Bredda: the 2 farmers of the group, never the blocked one", copies);

// The numbers: phone sent, then shown and tapped; in Bredda 2, read when opened.
await p.reload();
let r = await row(p, "Goat vaccines").innerText();
check(/1 sent/.test(r) && /0% shown/.test(r) && /2 farmers/.test(r) && /0% read/.test(r), "table: 1 phone sent, 0% shown; 2 farmers in Bredda, 0 read", r.replace(/\n/g, " | "));
await fetch(`${BASE}/api/push/shown`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: got[0].shown }) });
await fetch(`${BASE}/api/push/tapped`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: got[0].shown }) });
await fetch(`${BASE}/api/push/tapped`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: "0".repeat(32) }) });
await p.reload();
r = await row(p, "Goat vaccines").innerText();
check(/1 sent/.test(r) && /100% shown \(1\)/.test(r), "phone shown: 100% of phones sent to (not of farmers)", r.replace(/\n/g, " | "));
check((await row(p, "Goat vaccines").locator("td").nth(4).innerText()).trim() === "1", "phone tapped: 1, apart from reads in Bredda", await row(p, "Goat vaccines").locator("td").nth(4).innerText());

// ---- The farmer without a phone: the banner on Today, the bell, Messages ----
await fp.goto(`${BASE}/today`);
const banner = fp.getByRole("region", { name: "Message from Bredda" });
await banner.waitFor();
check((await banner.innerText()).includes("Goat vaccines"), "Today: the message, for a farmer without phone notifications");
check((await fp.getByRole("link", { name: "Messages, 1 new" }).count()) === 1, "the bell: 1 new");
await shot(fp, "farmer-today-message", false);
await banner.getByRole("button", { name: "Close" }).click();
await banner.waitFor({ state: "detached" });
check((await fp.getByRole("link", { name: "Messages, 1 new" }).count()) === 1, "closed on Today: still new behind the bell");
await fp.getByRole("link", { name: "Messages, 1 new" }).click();
await fp.getByRole("heading", { level: 1, name: "Messages" }).waitFor();
await fp.getByText("Goat vaccines").waitFor();
check((await fp.getByText("New", { exact: true }).count()) === 1, "Messages: marked New on this visit");
check((await fp.getByRole("link", { name: "Messages", exact: true }).count()) === 1, "on Messages: the bell shows no number");
await shot(fp, "farmer-messages", false);
check((await db.query(`SELECT "readAt" FROM "FarmerMessage" WHERE "userId"=$1`, [noPhone])).rows[0].readAt !== null, "opened behind the bell: read");
await fp.goto(`${BASE}/today`);
await fp.getByRole("heading", { level: 1 }).first().waitFor();
check((await fp.getByRole("link", { name: "Messages", exact: true }).count()) === 1, "the bell: nothing new now");
await p.reload();
r = await row(p, "Goat vaccines").innerText();
check(/50% read \(1\)/.test(r), "table: 1 of 2 farmers read it in Bredda", r.replace(/\n/g, " | "));

// ---- On Today, a late job comes first, the message from Bredda under it ----
{
  const goat = (await db.query(`SELECT id FROM "Animal" WHERE "userId"=$1`, [noPhone])).rows[0].id;
  await db.query(`INSERT INTO "Reminder" (id, "animalId", type, "dueDate", status, "updatedAt") VALUES ('e2e_job_late_msg', $1, 'HEAT_CHECK', (now() AT TIME ZONE 'Africa/Lagos')::date - 3, 'PENDING', now())`, [goat]);
  await db.query(`INSERT INTO "AdminMessage" (id, title, body, url, audience, "toLabel", timing, status, "createdByEmail", "sentAt") VALUES ('e2e_msg_late', 'Second news', 'After the job.', '/today', 'ONE', 'x', 'NOW', 'SENT', 'owner@bredda.test', now())`);
  await db.query(`INSERT INTO "FarmerMessage" (id, "messageId", "userId") VALUES ('e2e_fm_late', 'e2e_msg_late', $1)`, [noPhone]);
  await fp.goto(`${BASE}/today`);
  const job = fp.getByRole("region", { name: "Do this first" });
  const news = fp.getByRole("region", { name: "Message from Bredda" });
  await news.waitFor();
  await job.waitFor();
  const jobFirst = await job.evaluate((j, n) => !!(j.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING), await news.elementHandle());
  check(jobFirst, "Today: the late job first, the message from Bredda under it");
  await shot(fp, "farmer-today-late-job-and-message", false);
  await db.query(`DELETE FROM "Reminder" WHERE id='e2e_job_late_msg'`);
}

// ---- One farmer, from the farmer's page ----
await p.goto(`${BASE}/admin/farmers/${kano.userId}`);
await p.getByRole("link", { name: "Send a message" }).click();
await p.waitForURL(/\/admin\/messages\?to=/);
await counts.filter({ hasText: /(^|\s)1 farmer sees/ }).waitFor();
check((await counts.innerText()).includes("1 farmer sees it in Bredda · 1 phone on 1 farmer"), "one farmer, from her page: chosen, 1 farmer", await counts.innerText());

// ---- Everyone: with the 7am reminders, one a day, a fresh Google sign-in ----
await p.getByRole("radio", { name: "Everyone" }).click();
await p.fill("#m-title", "Happy new year");
await p.fill("#m-text", "Thank you for using Bredda. May your animals do well this year.");
await p.getByRole("radio", { name: "With the 7am reminders" }).click();
await counts.filter({ hasText: "farmers see it in Bredda" }).waitFor();
await p.getByRole("button", { name: "Check and send" }).click();
await p.getByLabel("Type SEND to send it").fill("SEND");
await p.getByRole("button", { name: /^Schedule for/ }).click();
await p.getByText(/Scheduled: it goes out/).waitFor();
const everyone = (await db.query(`SELECT id, status, timing, to_char("sendDate",'YYYY-MM-DD') d FROM "AdminMessage" WHERE title='Happy new year'`)).rows[0];
check(everyone?.status === "SCHEDULED" && everyone.timing === "MORNING", "everyone: scheduled with the 7am reminders", everyone);
// A second one for that day: refused.
await p.fill("#m-title", "Second one");
await p.fill("#m-text", "This must not go out the same day.");
await p.getByRole("button", { name: "Check and send" }).click();
await p.getByLabel("Type SEND to send it").fill("SEND");
await p.getByRole("button", { name: /^Schedule for/ }).click();
await p.getByText("There is already a message to everyone on that day. One a day at most.").waitFor();
check(true, "everyone twice the same day: refused");
// Sign-in too old: asked to sign in again.
await db.query(`UPDATE "AdminSession" SET "reauthAt" = "reauthAt" - interval '1 hour'`);
await db.query(`UPDATE "AdminMessage" SET status='CANCELLED' WHERE id=$1`, [everyone.id]);
await p.getByRole("button", { name: /^Schedule for/ }).click();
await p.getByText("Sign in with Google again to message everyone.").waitFor();
check((await p.getByRole("link", { name: "Sign in again" }).getAttribute("href")).startsWith("/api/admin/google/start?step=reauth"), "everyone without a fresh sign-in: Sign in again");
await db.query(`UPDATE "AdminMessage" SET status='SCHEDULED', "cancelledAt"=NULL WHERE id=$1`, [everyone.id]);

// A group that is every farmer gets the Everyone rules on the server: for a moment, every other
// farmer is blocked, so Goats · Ekiti is everyone. The sign-in is still too old (above).
const others = (await db.query(`SELECT id FROM "User" WHERE "blockedAt" IS NULL AND id <> ALL($1)`, [[withPhone.userId, noPhone]])).rows.map((r) => r.id);
await db.query(`UPDATE "User" SET "blockedAt"=now() WHERE id = ANY($1)`, [others]);
try {
  await p.goto(`${BASE}/admin/messages`);
  await p.selectOption("#m-type", "GOAT");
  await p.selectOption("#m-state", STATE);
  await p.fill("#m-title", "Every goat farmer");
  await p.fill("#m-text", "This group is everyone right now.");
  await counts.filter({ hasText: /(^|\s)2 farmers see/ }).waitFor();
  await p.getByRole("button", { name: "Check and send" }).click();
  await p.getByLabel("Type SEND to send it").fill("SEND");
  await p.getByRole("button", { name: "Send to 2 farmers" }).click();
  await p.getByText("This group is every farmer. Sign in with Google again to message everyone.").waitFor();
  check((await db.query(`SELECT count(*)::int n FROM "AdminMessage" WHERE title='Every goat farmer'`)).rows[0].n === 0, "a group that is every farmer: the Everyone rules (fresh sign-in), nothing sent");
  // With a fresh sign-in, still one a day: there is already one to everyone today.
  await db.query(`UPDATE "AdminSession" SET "reauthAt" = now() AT TIME ZONE 'UTC'`);
  await db.query(`UPDATE "AdminMessage" SET "sendDate" = (now() AT TIME ZONE 'Africa/Lagos')::date WHERE id=$1`, [everyone.id]);
  await p.getByRole("button", { name: "Send to 2 farmers" }).click();
  await p.getByText(/This group is every farmer, and there is already a message to everyone on that day/).waitFor();
  check((await db.query(`SELECT count(*)::int n FROM "AdminMessage" WHERE title='Every goat farmer'`)).rows[0].n === 0, "a group that is every farmer: one a day with everyone");
} finally {
  await db.query(`UPDATE "User" SET "blockedAt"=NULL WHERE id = ANY($1)`, [others]);
}

// The 7am job sends it (its day moved to today, as if it were tomorrow morning).
await db.query(`UPDATE "AdminMessage" SET "sendDate" = (now() AT TIME ZONE 'Africa/Lagos')::date WHERE id=$1`, [everyone.id]);
const morning = await runCron(BASE, "push-morning");
check(morning.status === 200 && morning.body.messages?.sent === 1, "the 7am job sent the scheduled message", morning.body?.messages);
const sent = (await db.query(`SELECT status, farmers FROM "AdminMessage" WHERE id=$1`, [everyone.id])).rows[0];
check(sent.status === "SENT" && sent.farmers > 3, "everyone: sent to every farmer not blocked", sent);
check((await db.query(`SELECT count(*)::int n FROM "FarmerMessage" WHERE "messageId"=$1 AND "userId"=$2`, [everyone.id, blocked.userId])).rows[0].n === 0, "everyone: never the blocked farmer");
check((await runCron(BASE, "push-morning")).body.messages?.sent === 0, "the 7am job run again: nothing sent twice");

// Cancel a scheduled one.
await p.goto(`${BASE}/admin/messages`);
await p.getByRole("radio", { name: "A group" }).click();
await p.selectOption("#m-type", "GOAT");
await p.selectOption("#m-state", STATE);
await p.fill("#m-title", "Market day");
await p.fill("#m-text", "Market day moves to Saturday this week.");
await p.getByRole("radio", { name: "With the 6pm reminders" }).click();
await counts.filter({ hasText: /(^|\s)2 farmers see/ }).waitFor();
await p.getByRole("button", { name: "Check and send" }).click();
await p.getByLabel("Type SEND to send it").fill("SEND");
await p.getByRole("button", { name: /^Schedule for/ }).click();
await p.getByText(/Scheduled: it goes out/).waitFor();
await p.reload();
await row(p, "Market day").getByRole("button", { name: "Cancel" }).click();
await row(p, "Market day").getByText("Cancelled").waitFor();
await db.query(`UPDATE "AdminMessage" SET "sendDate" = (now() AT TIME ZONE 'Africa/Lagos')::date WHERE title='Market day'`);
await runCron(BASE, "push-evening");
check((await db.query(`SELECT status FROM "AdminMessage" WHERE title='Market day'`)).rows[0].status === "CANCELLED", "cancelled: the 6pm job does not send it");

// History.
await p.goto(`${BASE}/admin/history`);
await p.getByRole("heading", { level: 1, name: "History" }).waitFor();
await p.getByText("Cancelled a scheduled message").first().waitFor({ timeout: 15000 }).catch(() => {});
const hist = await p.locator("main").innerText();
for (const l of ["Sent a message to themselves (test)", "Sent a message to farmers", "Scheduled a message to farmers", "Cancelled a scheduled message"]) check(hist.includes(l), `History: ${l}`, hist.slice(0, 600));

// Screenshots: the page with real numbers.
await p.goto(`${BASE}/admin/messages`);
await p.getByRole("heading", { level: 1, name: "Messages" }).waitFor();
await shot(p, "admin-messages-laptop");
const pp = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await ctx.storageState() })).newPage();
await pp.goto(`${BASE}/admin/messages`);
await pp.getByRole("heading", { level: 1, name: "Messages" }).waitFor();
await shot(pp, "admin-messages-phone");

await b.close();
await db.end();
done();
