// The daily reminder SMS job. With no SMS service set up (invite mode) it must do nothing:
// send nothing, log nothing and mark nothing as sent. With Termii (SMS mode, a fake one) it
// still sends as before. Only Vercel Cron's secret may run it.
// Then the 7-day wait after "Not sure" on a pregnancy check: no SMS or phone reminder for that
// check while it waits, another job of hers still comes, and on day 7 the check comes again.
import { chromium } from "playwright";
import {
  MODE, TERMII, TODAY, BASE, PUSH, addDays, connectDb, e164, makeAnimal, makeEvent, makeFarmer, makeJob, makePhone,
  newContext, openPush, phone, pushMessages, runCron, signUp, suite,
} from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const three = MODE === "sms" ? "951" : "952";
const farmer = await makeFarmer(db, e164(three), { sms: true });
const animal = await makeAnimal(db, farmer.userId, { name: "Adaeze" });
const job = await makeJob(db, animal, "HEAT_CHECK", TODAY);
const smsLogs = async () => Number((await db.query(`SELECT count(*) n FROM "SmsLog"`)).rows[0].n);
const before = await smsLogs();

const denied = await runCron(BASE, "send-reminders", "wrong-secret");
check(denied.status === 401, "without Vercel Cron's secret: refused", denied.status);
const none = await runCron(BASE, "send-reminders", "");
check(none.status === 401, "with no secret at all: refused", none.status);

const run = await runCron(BASE, "send-reminders");
const row = (await db.query(`SELECT "sentAt", "smsLogId" FROM "Reminder" WHERE id=$1`, [job])).rows[0];
const mine = Number((await db.query(`SELECT count(*) n FROM "SmsLog" WHERE "userId"=$1`, [farmer.userId])).rows[0].n);

if (MODE === "sms") {
  check(run.status === 200 && run.body.sent >= 1, "Termii set: the job sends", run.body);
  check(row.sentAt !== null && row.smsLogId !== null, "Termii set: the job is marked as sent", row);
  const texts = await (await fetch(`${TERMII}/messages`)).json();
  const text = texts.filter((m) => `+${m.to}` === e164(three)).at(-1)?.sms ?? "";
  check(text.includes("Adaeze"), "Termii set: the farmer gets the SMS", text);
} else {
  check(run.status === 200 && run.body.skipped === "SMS is not set up", "no SMS service: the job says it did nothing", run.body);
  check((await smsLogs()) === before && mine === 0, "no SMS service: nothing logged", { before, after: await smsLogs() });
  check(row.sentAt === null && row.smsLogId === null, "no SMS service: nothing marked as sent", row);
  const again = await runCron(BASE, "send-reminders");
  check(again.body.skipped === "SMS is not set up" && (await smsLogs()) === before, "a second run: still nothing");
}

// =============================================================================================
// The 7-day wait after "Not sure" on a pregnancy check
// =============================================================================================
{
  const four = MODE === "sms" ? "953" : "954";
  const b = await chromium.launch();
  const p = await (await newContext(b, {}, { ip: "10.31.0.1" })).newPage();
  p.setDefaultTimeout(15000);
  await signUp(p, phone(four), "4321");
  const me = (await db.query(`SELECT u.id, s.id AS session FROM "User" u JOIN "Session" s ON s."userId"=u.id WHERE u.phone=$1 ORDER BY s."createdAt" DESC LIMIT 1`, [e164(four)])).rows[0];
  const myPhone = await makePhone(db, { userId: me.id, sessionId: me.session });

  // Wanda, crossed 31 days ago: her pregnancy check was due 3 days ago and was already texted then.
  const wanda = await makeAnimal(db, me.id, { name: "Wanda" });
  await makeEvent(db, wanda, "SERVED", addDays(TODAY, -31));
  const check28 = await makeJob(db, wanda, "PREGNANCY_CHECK", addDays(TODAY, -3));
  await makeJob(db, wanda, "BIRTH_DUE", addDays(TODAY, -31 + 107));
  await db.query(`UPDATE "Reminder" SET "sentAt" = now() - interval '3 days' WHERE id=$1`, [check28]);

  // Day 0: the farmer answers Not sure on her page.
  await p.goto(`${BASE}/animals/${wanda}`);
  await p.getByRole("region", { name: "Her next job" }).getByRole("button", { name: "Mark as done" }).click();
  const q = p.getByRole("group", { name: /\?$/ });
  await q.getByRole("button", { name: "Not sure" }).click();
  await q.waitFor({ state: "detached" });
  await p.waitForLoadState("networkidle");
  await b.close();
  const job = async () => (await db.query(`SELECT status, to_char("snoozedUntil",'YYYY-MM-DD') AS until, "sentAt" FROM "Reminder" WHERE id=$1`, [check28])).rows[0];
  let j = await job();
  check(j.status === "PENDING" && j.until === addDays(TODAY, 7) && j.sentAt === null, "Not sure: open, asked again in 7 days, ready to be texted again", j);

  // "day n of the wait": every date of hers moved back n days, as if n days had passed.
  let day = 0;
  async function goTo(n) {
    const back = n - day;
    day = n;
    await db.query(`UPDATE "Reminder" SET "dueDate" = "dueDate" - $2::int, "snoozedUntil" = "snoozedUntil" - ($2 || ' days')::interval WHERE "animalId"=$1`, [wanda, back]);
    await db.query(`UPDATE "BreedingEvent" SET date = date - $2::int WHERE "animalId"=$1`, [wanda, back]);
    await db.query(`DELETE FROM "PushSend" WHERE "userId"=$1`, [me.id]); // a new day for the once-a-day phone reminder
  }
  /** Runs the 7am jobs and returns what this farmer got: phone messages and SMS texts. */
  async function morning() {
    await fetch(`${PUSH}/messages`, { method: "DELETE" });
    const textsBefore = MODE === "sms" ? (await (await fetch(`${TERMII}/messages`)).json()).length : 0;
    const sms = await runCron(BASE, "send-reminders");
    const push = await runCron(BASE, "push-morning");
    const pushed = (await pushMessages()).filter((m) => m.path === myPhone.path).map((m) => openPush(myPhone.keys, m.body).body);
    const texts = MODE === "sms" ? (await (await fetch(`${TERMII}/messages`)).json()).slice(textsBefore).filter((m) => `+${m.to}` === e164(four)).map((m) => m.sms) : [];
    return { ok: sms.status === 200 && push.status === 200, pushed, texts };
  }

  // Day 1: nothing about the check.
  await goTo(1);
  let got = await morning();
  check(got.ok && got.pushed.length === 0 && got.texts.length === 0, "day 1 of the wait: no phone reminder, no SMS", got);

  // Day 3: she gets another job while she waits. It still comes, without the check.
  await goTo(3);
  const heat = await makeJob(db, wanda, "HEAT_CHECK", TODAY);
  got = await morning();
  check(got.ok && got.pushed.join() === "Check Wanda for heat today", "day 3, another job: the phone reminder is that job only", got.pushed);
  if (MODE === "sms") check(got.texts.length === 1 && /heat/i.test(got.texts[0]) && !/pregnan/i.test(got.texts[0]), "day 3, another job: the SMS is that job only", got.texts);
  j = await job();
  check(j.status === "PENDING" && j.until === addDays(TODAY, 4) && j.sentAt === null, "day 3: the check still waits, not texted", j);
  await db.query(`UPDATE "Reminder" SET status='DONE', "completedAt"=now() WHERE id=$1`, [heat]); // she does the heat check

  // Day 6: still nothing.
  await goTo(6);
  got = await morning();
  check(got.ok && got.pushed.length === 0 && got.texts.length === 0, "day 6 of the wait: no phone reminder, no SMS", got);

  // Day 7: the check comes again.
  await goTo(7);
  got = await morning();
  check(got.ok && got.pushed.join() === "Check if Wanda is pregnant today", "day 7: the phone reminder comes", got.pushed);
  if (MODE === "sms") check(got.texts.length === 1 && /Wanda/.test(got.texts[0]) && /pregnan/i.test(got.texts[0]), "day 7: the SMS comes", got.texts);
  else check(got.texts.length === 0, "day 7, no SMS service: no SMS");
}

await db.end();
done();
