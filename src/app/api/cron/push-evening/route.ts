import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { cronAuthorized } from "@/lib/cron-auth";
import { measure } from "@/lib/perf";
import { todayInNigeria } from "@/lib/animals";
import { recordRun } from "@/lib/cron-run";
import { sendScheduledMessages } from "@/lib/farmer-messages";
import { runPushSlot } from "@/lib/push-run";

// Evening phone reminders: only for jobs due today that are still not answered. Vercel Cron
// calls this every day at 17:00 UTC, so between 18:00 and 18:59 in Lagos. See vercel.json.
export const maxDuration = 300;

export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = todayInNigeria();
  // Noted as run (CronRun), so the admin sees a job that did not run or did not finish.
  const result = await recordRun(prisma, "push-evening", today, async () => {
    // The birth alarm first (its own urgent message), then the ordinary one, which leaves its births out.
    const birthAlarm = await measure("cron push-evening birth alarm", () =>
      runPushSlot(prisma, "BIRTH_EVENING", today),
    );
    if (birthAlarm)
      console.log(
        `Birth alarm (evening) for ${today}:`,
        JSON.stringify(birthAlarm),
      );
    const summary = await measure("cron push-evening", () =>
      runPushSlot(prisma, "EVENING", today),
    );
    if (summary)
      console.log(
        `Evening phone reminders for ${today}:`,
        JSON.stringify(summary),
      );
    // Messages from Bredda staff waiting for this job ("with the 6pm reminders").
    const messages = await measure("cron push-evening messages", () =>
      sendScheduledMessages(prisma, "EVENING", today),
    );
    if (messages.messages)
      console.log(
        `Staff messages with the evening job for ${today}:`,
        JSON.stringify(messages),
      );
    return {
      date: today,
      ...(summary ?? { skipped: "Phone reminders are not set up" }),
      ...(birthAlarm ? { birthAlarm } : {}),
      messages,
    };
  });
  return Response.json(result);
}
