// The daily reminder SMS job. With no SMS service set up (invite mode) it must do nothing:
// send nothing, log nothing and mark nothing as sent. With Termii (SMS mode, a fake one) it
// still sends as before. Only Vercel Cron's secret may run it.
import { MODE, TERMII, TODAY, BASE, connectDb, e164, makeAnimal, makeFarmer, makeJob, runCron, suite } from "./lib.mjs";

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

await db.end();
done();
