import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { cronAuthorized } from "@/lib/cron-auth";
import { measure } from "@/lib/perf";
import { todayInNigeria } from "@/lib/animals";
import { recordRun } from "@/lib/cron-run";
import { runPushSlot } from "@/lib/push-run";

// The birth alarm's midday message (its 7am and 6pm ones go with push-morning and push-evening).
// Vercel Cron calls this every day at 12:00 UTC, so between 13:00 and 13:59 in Lagos: Vercel's
// free plan allows daily jobs only, started anywhere within the hour. See vercel.json.
export const maxDuration = 300;

export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = todayInNigeria();
  // Noted as run (CronRun), so the admin sees a job that did not run or did not finish.
  const result = await recordRun(prisma, "birth-alarm", today, async () => {
    const summary = await measure("cron birth-alarm", () =>
      runPushSlot(prisma, "BIRTH_MIDDAY", today),
    );
    if (summary)
      console.log(
        `Birth alarm (midday) for ${today}:`,
        JSON.stringify(summary),
      );
    return {
      date: today,
      ...(summary ?? { skipped: "Phone reminders are not set up" }),
    };
  });
  return Response.json(result);
}
