// The daily jobs note their run (CronRun) for the admin, but reminders never depend on it: with
// the record table gone, every job still answers and still sends. Fake farmers only.
import { connectDb, makeAnimal, makeEvent, makeFarmer, makeJob, makePhone, openPush, pushMessages, runCron, BASE, PUSH, addDays, lagosToday, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const T = lagosToday();
const clear = () => fetch(`${PUSH}/messages`, { method: "DELETE" });
const inbox = async (ph) => (await pushMessages()).filter((m) => m.path === ph.path).map((m) => openPush(ph.keys, m.body).body);

// A farmer with a heat check today and a sow whose birth date is today (birth alarm on).
const f = await makeFarmer(db, "+2348039991101");
const ph = await makePhone(db, f);
await makeJob(db, await makeAnimal(db, f.userId, { name: "Runa" }), "HEAT_CHECK", T);
const sow = await makeAnimal(db, f.userId, { name: "Sola" });
await makeEvent(db, sow, "SERVED", addDays(T, -114));
await makeJob(db, sow, "BIRTH_DUE", addDays(T, -7), { status: "DONE" });

// Normally: the run is noted, with when it finished and what it did.
await clear();
const ok = await runCron(BASE, "birth-alarm");
const row = (await db.query(`SELECT "finishedAt", summary FROM "CronRun" WHERE job='birth-alarm' AND date=$1`, [T])).rows[0];
check(ok.status === 200 && row?.finishedAt && row.summary?.date === T, "a run is noted: started, finished, what it did", row);
check((await inbox(ph)).includes("URGENT: Has Sola given birth?"), "…and the birth alarm went out", await inbox(ph));

// The record cannot be saved (the table is gone): every job still answers and still sends.
await db.query(`ALTER TABLE "CronRun" RENAME TO "CronRun_off"`);
try {
  await db.query(`DELETE FROM "PushSend" WHERE "userId"=$1`, [f.userId]);
  await clear();
  for (const job of ["send-reminders", "push-morning", "birth-alarm", "push-evening"]) {
    const r = await runCron(BASE, job);
    check(r.status === 200 && r.body?.date === T, `record failing: ${job} still answers`, { status: r.status, body: r.body });
  }
  const got = await inbox(ph);
  check(got.some((b) => b.startsWith("URGENT: Has Sola given birth?")), "record failing: the birth alarm still went out", got);
  check(got.some((b) => /Runa/.test(b)), "record failing: the ordinary reminder still went out", got);
} finally {
  await db.query(`ALTER TABLE "CronRun_off" RENAME TO "CronRun"`);
}

await db.end();
done();
