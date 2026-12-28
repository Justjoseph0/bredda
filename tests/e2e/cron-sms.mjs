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
// Helpers for "days later": a farmer signed up in the app with one phone for reminders.
// =============================================================================================
async function farmerInApp(digits, ip) {
  const b = await chromium.launch();
  const p = await (await newContext(b, {}, { ip })).newPage();
  p.setDefaultTimeout(15000);
  await signUp(p, phone(digits), "4321");
  const me = (await db.query(`SELECT u.id, s.id AS session FROM "User" u JOIN "Session" s ON s."userId"=u.id WHERE u.phone=$1 ORDER BY s."createdAt" DESC LIMIT 1`, [e164(digits)])).rows[0];
  const myPhone = await makePhone(db, { userId: me.id, sessionId: me.session });
  return { b, p, me, myPhone };
}

/** goTo(n): every date of this animal moved back n days, as if n days had passed. morning(): runs the 7am jobs. */
/**
 * The 7am phone message for one job today: on a Sunday it is the week's summary instead (the
 * app's design: push-messages.ts), so a run on a Sunday expects that.
 */
const SUNDAY = new Date(`${TODAY}T12:00:00Z`).getUTCDay() === 0;
const dailyMessage = (weekday, sunday) => (SUNDAY ? `This week: 1 job. Today: ${sunday}.` : weekday);

function daysOf(animalId, userId, myPhone, phoneE164) {
  let day = 0;
  async function goTo(n) {
    const back = n - day;
    day = n;
    await db.query(`UPDATE "Reminder" SET "dueDate" = "dueDate" - $2::int, "snoozedUntil" = "snoozedUntil" - ($2 || ' days')::interval, "sentAt" = "sentAt" - ($2 || ' days')::interval WHERE "animalId"=$1`, [animalId, back]);
    await db.query(`UPDATE "BreedingEvent" SET date = date - $2::int WHERE "animalId"=$1`, [animalId, back]);
    await db.query(`DELETE FROM "PushSend" WHERE "userId"=$1`, [userId]); // a new day for the once-a-day phone reminder
  }
  /** What this farmer got from the 7am jobs: phone messages and SMS texts. */
  async function morning() {
    await fetch(`${PUSH}/messages`, { method: "DELETE" });
    const textsBefore = MODE === "sms" ? (await (await fetch(`${TERMII}/messages`)).json()).length : 0;
    const sms = await runCron(BASE, "send-reminders");
    const push = await runCron(BASE, "push-morning");
    const pushed = (await pushMessages()).filter((m) => m.path === myPhone.path).map((m) => openPush(myPhone.keys, m.body).body);
    const texts = MODE === "sms" ? (await (await fetch(`${TERMII}/messages`)).json()).slice(textsBefore).filter((m) => `+${m.to}` === phoneE164).map((m) => m.sms) : [];
    return { ok: sms.status === 200 && push.status === 200, pushed, texts };
  }
  return { goTo, morning };
}

// =============================================================================================
// The 7-day wait after "Not sure" on a pregnancy check
// =============================================================================================
{
  const four = MODE === "sms" ? "953" : "954";
  const { b, p, me, myPhone } = await farmerInApp(four, "10.31.0.1");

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

  const { goTo, morning } = daysOf(wanda, me.id, myPhone, e164(four));

  // Day 1: nothing about the check.
  await goTo(1);
  let got = await morning();
  check(got.ok && got.pushed.length === 0 && got.texts.length === 0, "day 1 of the wait: no phone reminder, no SMS", got);

  // Day 3: she gets another job while she waits. It still comes, without the check.
  await goTo(3);
  const heat = await makeJob(db, wanda, "HEAT_CHECK", TODAY);
  got = await morning();
  check(got.ok && got.pushed.join() === dailyMessage("Check Wanda for heat today", "check Wanda for heat"), "day 3, another job: the phone reminder is that job only", got.pushed);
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
  check(got.ok && got.pushed.join() === dailyMessage("Check if Wanda is pregnant today", "check if Wanda is pregnant"), "day 7: the phone reminder comes", got.pushed);
  if (MODE === "sms") check(got.texts.length === 1 && /Wanda/.test(got.texts[0]) && /pregnan/i.test(got.texts[0]), "day 7: the SMS comes", got.texts);
  else check(got.texts.length === 0, "day 7, no SMS service: no SMS");
}

// =============================================================================================
// "Not yet" on "Has she given birth?": asked again the next day, every day, until Yes
// =============================================================================================
{
  const five = MODE === "sms" ? "955" : "956";
  const { b, p, me, myPhone } = await farmerInApp(five, "10.31.0.2");
  // Hope, crossed 120 days ago: her birth date was 6 days ago. "Get ready for birth" was texted and done.
  const hope = await makeAnimal(db, me.id, { name: "Hope" });
  await makeEvent(db, hope, "SERVED", addDays(TODAY, -120));
  const birthJob = await makeJob(db, hope, "BIRTH_DUE", addDays(TODAY, -13), { status: "DONE" });
  await db.query(`UPDATE "Reminder" SET "sentAt" = $2::date + interval '6 hours' WHERE id=$1`, [birthJob, addDays(TODAY, -13)]);
  const { goTo, morning } = daysOf(hope, me.id, myPhone, e164(five));
  const job = async () => (await db.query(`SELECT to_char("snoozedUntil",'YYYY-MM-DD') AS until, "sentAt" FROM "Reminder" WHERE id=$1`, [birthJob])).rows[0];
  const birthCard = () => p.getByRole("region", { name: "Has she given birth?" });
  async function notYet() {
    await p.goto(`${BASE}/animals/${hope}`);
    await birthCard().getByRole("button", { name: "Not yet", exact: true }).click();
    await birthCard().getByText("We’ll ask you again tomorrow").waitFor();
    await p.waitForLoadState("networkidle");
  }
  // Her birth alarm is on (the default): the phone question comes as its urgent message.
  const asked = "URGENT: Has Hope given birth?";
  const askedSms = "Bredda: Sow Hope - has she given birth?";

  let got = await morning();
  check(got.ok && got.pushed.join() === asked, "birth date passed: the phone reminder asks", got.pushed);
  if (MODE === "sms") check(got.texts.join() === askedSms, "birth date passed: the SMS asks", got.texts);

  // Day 0: Not yet, on her page.
  await notYet();
  check((await birthCard().getByRole("button", { name: "Undo" }).count()) === 1, "her page: We’ll ask you again tomorrow, with Undo");
  let j = await job();
  check(j.until === addDays(TODAY, 1) && j.sentAt === null, "Not yet: asked again tomorrow, ready to be texted again", j);
  await p.goto(`${BASE}/today`); await p.waitForLoadState("networkidle");
  const row = (await p.getByRole("main").locator("li").filter({ hasText: "Hope" }).first().innerText()).replace(/\n/g, " / ");
  check(row.includes("We’ll ask you again tomorrow") && row.includes("Undo"), "Today: We’ll ask you again tomorrow, with Undo", row);
  got = await morning();
  check(got.ok && got.pushed.length === 0 && got.texts.length === 0, "the rest of day 0: nothing more", got);

  // Day 1: asked again. Not yet again.
  await goTo(1);
  got = await morning();
  check(got.pushed.join() === asked, "day 1: the phone reminder asks again", got.pushed);
  if (MODE === "sms") check(got.texts.join() === askedSms, "day 1: the SMS asks again", got.texts);
  await notYet();

  // Day 2: her birth is now 8 days late, and it still asks.
  await goTo(2);
  got = await morning();
  check(got.pushed.join() === asked, "day 2 (birth 8 days late): the phone reminder still asks", got.pushed);
  if (MODE === "sms") check(got.texts.join() === askedSms, "day 2: the SMS still asks", got.texts);

  // Day 3, not answered on day 2: the phone still asks, the SMS is not sent twice for one answer.
  await goTo(3);
  got = await morning();
  check(got.pushed.join() === asked, "day 3, no answer yesterday: the phone reminder still asks", got.pushed);
  check(got.texts.length === 0, "day 3, no answer yesterday: no second SMS", got.texts);

  // Yes, she gave birth yesterday: nothing more.
  await p.goto(`${BASE}/animals/${hope}`);
  await birthCard().getByRole("button", { name: "Yes", exact: true }).click();
  await p.locator("input[type=date]").fill(addDays(TODAY, -1));
  await p.getByRole("button", { name: "Save birth" }).click();
  await birthCard().waitFor({ state: "detached" });
  await b.close();
  await goTo(4);
  got = await morning();
  check(got.ok && got.pushed.length === 0 && got.texts.length === 0, "after Yes: not asked again", got);
}

await db.end();
done();
