// Notes each daily job's run (CronRun): started, then finished with what it did. A job Vercel did
// not start has no row; one that broke part way has no finish. The admin's Overview shows both.
import type { Prisma, PrismaClient } from "../generated/prisma/client";

export const CRON_JOBS = ["send-reminders", "push-morning", "birth-alarm", "push-evening"] as const;
export type CronJob = (typeof CRON_JOBS)[number];

export async function recordRun<T>(prisma: PrismaClient, job: CronJob, todayIso: string, run: () => Promise<T>): Promise<T> {
  const date = new Date(`${todayIso}T00:00:00Z`);
  const row = await prisma.cronRun
    .upsert({ where: { job_date: { job, date } }, create: { job, date }, update: { startedAt: new Date(), finishedAt: null }, select: { id: true } })
    .catch((e) => {
      console.error(`Could not note the start of ${job}:`, e);
      return null;
    });
  const result = await run();
  if (row) {
    await prisma.cronRun
      .update({ where: { id: row.id }, data: { finishedAt: new Date(), summary: JSON.parse(JSON.stringify(result ?? null)) as Prisma.InputJsonValue }, select: { id: true } })
      .catch((e) => console.error(`Could not note the end of ${job}:`, e));
  }
  return result;
}
