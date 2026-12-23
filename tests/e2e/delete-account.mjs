// npm run account:delete: finds an account by phone number or Google email, shows what will go,
// deletes nothing unless "delete" is typed, then deletes the account, everything in it and every SMS
// record for its number, and leaves other farmers alone. Refuses the live database. Also: the daily
// job deletes SMS records older than 90 days.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { BASE, CRON_SECRET, connectDb, e164, googleSignIn, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const DB_URL = process.env.E2E_DATABASE_URL;
const run = String(Date.now()).slice(-6);
let ip = 0;

/** Runs the script on the test database, typing `answer`. LIVE_DATABASE_URL is blanked (.env cannot fill it). */
function script(arg, answer, env = {}) {
  const r = spawnSync(`${ROOT}/node_modules/.bin/tsx`, ["scripts/delete-account.ts", arg], {
    cwd: ROOT,
    input: `${answer}\n`,
    encoding: "utf8",
    env: { ...process.env, DATABASE_URL: DB_URL, DATABASE_URL_UNPOOLED: DB_URL, LIVE_DATABASE_URL: "", LIVE_DATABASE_URL_UNPOOLED: "", ...env },
  });
  return { out: `${r.stdout}${r.stderr}`, status: r.status };
}
async function farmer(three, pin) {
  const ctx = await newContext(b, {}, { ip: `10.49.0.${++ip}` });
  const p = await ctx.newPage();
  await signUp(p, phone(three), pin);
  const id = (await db.query(`SELECT id FROM "User" WHERE phone=$1`, [e164(three)])).rows[0].id;
  await db.query(`INSERT INTO "Animal"(id,"userId",type,sex,"dateOfBirth","updatedAt") VALUES ($1,$2,'PIG','FEMALE','2025-01-01',now())`, [`a-${id}`, id]);
  await db.query(`INSERT INTO "BreedingEvent"(id,"animalId",type,date) VALUES ($1,$2,'SERVED',current_date)`, [`e-${id}`, `a-${id}`]);
  return { id, ctx };
}
const sms = (phoneE164, userId, daysAgo = 0) =>
  db.query(`INSERT INTO "SmsLog"(id,"userId",phone,purpose,message,status,provider,"createdAt") VALUES ($1,$2,$3,'REMINDERS','test','SENT','termii', now() - ($4 || ' days')::interval)`, [
    `s-${Math.random().toString(36).slice(2)}`, userId, phoneE164, String(daysAgo),
  ]);
const count = async (sql, args) => (await db.query(sql, args)).rows[0].n;

// ---- By phone number ----
const a = await farmer("771", "2580");
const keep = await farmer("772", "1470");
await db.query(`UPDATE "User" SET "googleSub"=$2, "googleEmail"=$3 WHERE id=$1`, [a.id, `del-${run}`, `del.${run}@example.com`]);
await sms(e164("771"), null); // a text to the number before the account existed
await sms(e164("771"), a.id);
await sms(e164("772"), keep.id);

const no = script(phone("771"), "nope");
check(/Animals\s+1\b/.test(no.out) && /Breeding records\s+1\b/.test(no.out) && /Logged in on\s+1\b/.test(no.out), "shows what will be deleted", no.out.split("\n").filter((l) => /^\s{2}\S/.test(l)).join(" | "));
check(/SMS records \(incl\. all to \+234803771\d{4}\)\s+\d+/.test(no.out), "SMS records for that number are included");
check(no.out.includes("Nothing was deleted") && (await count(`SELECT count(*)::int n FROM "User" WHERE id=$1`, [a.id])) === 1, "anything but \"delete\": nothing deleted");
check(!no.out.includes("postgres:postgres"), "never prints the database password");

const yes = script(phone("771"), "delete");
check(yes.status === 0 && yes.out.includes("Done."), "typed delete: done", yes.out.split("\n").at(-2));
check((await count(`SELECT count(*)::int n FROM "User" WHERE id=$1`, [a.id])) === 0, "account deleted");
check((await count(`SELECT count(*)::int n FROM "Animal" WHERE "userId"=$1`, [a.id])) === 0 && (await count(`SELECT count(*)::int n FROM "BreedingEvent" WHERE id=$1`, [`e-${a.id}`])) === 0, "its animals and breeding records too");
check((await count(`SELECT count(*)::int n FROM "Session" WHERE "userId"=$1`, [a.id])) === 0, "logged out everywhere");
check((await count(`SELECT count(*)::int n FROM "SmsLog" WHERE phone=$1 OR "userId"=$2`, [e164("771"), a.id])) === 0, "every SMS record for the number, from before the account too");
check((await count(`SELECT count(*)::int n FROM "PhoneVerification" WHERE phone=$1`, [e164("771")])) === 0, "its sign-up code requests");
check((await count(`SELECT count(*)::int n FROM "RateLimit" WHERE key LIKE $1`, [`%:${e164("771")}`])) === 0, "its try counters");
check((await count(`SELECT count(*)::int n FROM "User" WHERE id=$1`, [keep.id])) === 1 && (await count(`SELECT count(*)::int n FROM "SmsLog" WHERE "userId"=$1`, [keep.id])) === 1 && (await count(`SELECT count(*)::int n FROM "Animal" WHERE "userId"=$1`, [keep.id])) === 1, "another farmer: untouched");
const gone = await keep.ctx.newPage();
await gone.goto(`${BASE}/today`);
check(gone.url().endsWith("/today"), "the other farmer is still logged in");

// ---- By Google email (any case) ----
const gctx = await newContext(b, {}, { ip: `10.49.1.1` });
const gp = await gctx.newPage();
await googleSignIn(gp, { sub: `del-g-${run}`, email: `Only.Google.${run}@Example.com` });
const gid = (await db.query(`SELECT id FROM "User" WHERE "googleSub"=$1`, [`del-g-${run}`])).rows[0].id;
const byMail = script(`ONLY.GOOGLE.${run}@EXAMPLE.COM`, "delete");
check(byMail.out.includes(`Google only.google.${run}@example.com`) && byMail.out.includes("(no phone number)"), "finds a Google-only account by email", byMail.out.split("\n").find((l) => l.startsWith("Account")));
check((await count(`SELECT count(*)::int n FROM "User" WHERE id=$1`, [gid])) === 0, "Google-only account deleted");
check(script(`nobody.${run}@example.com`, "delete").out.includes("No account uses"), "unknown email: says so");

// ---- A number without an account: only its SMS records ----
await sms(e164("773"), null);
const orphan = script(phone("773"), "delete");
check(orphan.out.includes("only what is saved for that number") && (await count(`SELECT count(*)::int n FROM "SmsLog" WHERE phone=$1`, [e164("773")])) === 0, "number without an account: its SMS records deleted");

// ---- Never the live database by mistake ----
const liveGuard = script(phone("772"), "delete", { LIVE_DATABASE_URL: DB_URL });
check(liveGuard.status !== 0 && liveGuard.out.includes("account:delete:live") && (await count(`SELECT count(*)::int n FROM "User" WHERE id=$1`, [keep.id])) === 1, "DATABASE_URL is live: refused, nothing deleted", liveGuard.out.trim());

// ---- The daily job: SMS records older than 90 days go ----
await sms(e164("772"), keep.id, 91);
await sms(e164("772"), keep.id, 89);
const cron = await fetch(`${BASE}/api/cron/push-morning`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
const body = await cron.json();
check(cron.ok && body.cleaned?.smsRecords >= 1, "daily job deletes old SMS records", body.cleaned);
check((await count(`SELECT count(*)::int n FROM "SmsLog" WHERE "userId"=$1 AND "createdAt" < now() - interval '90 days'`, [keep.id])) === 0, "none older than 90 days left");
check((await count(`SELECT count(*)::int n FROM "SmsLog" WHERE "userId"=$1 AND "createdAt" > now() - interval '90 days' AND "createdAt" < now() - interval '88 days'`, [keep.id])) === 1, "an 89-day-old one is kept");

await b.close();
await db.end();
done();
