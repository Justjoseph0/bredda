import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { cronAuthorized } from "@/lib/cron-auth";
import { measure } from "@/lib/perf";
import { deleteOldCounters } from "@/lib/rate-limit";
import { todayInNigeria } from "@/lib/animals";
import { recordRun } from "@/lib/cron-run";
import { sendScheduledMessages } from "@/lib/farmer-messages";
import { deleteOldPushSends, runPushSlot } from "@/lib/push-run";

// Morning phone reminders (and the Sunday summary). Vercel Cron calls this every day at
// 06:00 UTC, so between 07:00 and 07:59 in Lagos. See vercel.json.
export const maxDuration = 300;

export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = todayInNigeria();
  // Noted as run (CronRun), so the admin sees a job that did not run or did not finish.
  const result = await recordRun(prisma, "push-morning", today, async () => {
    // The birth alarm first (its own urgent message), then the ordinary one, which leaves its births out.
    const birthAlarm = await measure("cron push-morning birth alarm", () =>
      runPushSlot(prisma, "BIRTH_MORNING", today),
    );
    if (birthAlarm)
      console.log(
        `Birth alarm (morning) for ${today}:`,
        JSON.stringify(birthAlarm),
      );
    const summary = await measure("cron push-morning", () =>
      runPushSlot(prisma, "MORNING", today),
    );
    if (summary)
      console.log(
        `Morning phone reminders for ${today}:`,
        JSON.stringify(summary),
      );
    // Messages from Bredda staff waiting for this job ("with the 7am reminders").
    const messages = await measure("cron push-morning messages", () =>
      sendScheduledMessages(prisma, "MORNING", today),
    );
    if (messages.messages)
      console.log(
        `Staff messages with the morning job for ${today}:`,
        JSON.stringify(messages),
      );

    // Daily tidy-up: old rate-limit counters, codes, phone reminder records and SMS records.
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60_000);
    const cleaned = {
      counters: await deleteOldCounters(prisma),
      signupCodes: (
        await prisma.signupCode.deleteMany({
          where: { createdAt: { lt: twoDaysAgo } },
        })
      ).count,
      phoneCodes: (
        await prisma.phoneVerification.deleteMany({
          where: { createdAt: { lt: twoDaysAgo } },
        })
      ).count,
      pushSends: await deleteOldPushSends(prisma),
      // Records of texts and codes sent: kept 90 days (the privacy page says so).
      smsRecords: (
        await prisma.smsLog.deleteMany({
          where: {
            createdAt: { lt: new Date(Date.now() - 90 * 24 * 60 * 60_000) },
          },
        })
      ).count,
      // Taps on "Continue with Google" are only needed for the 10 minutes a sign-in may take.
      googleLogins: (
        await prisma.googleLogin.deleteMany({
          where: { createdAt: { lt: new Date(Date.now() - 60 * 60_000) } },
        })
      ).count,
    };
    return {
      date: today,
      ...(summary ?? { skipped: "Phone reminders are not set up" }),
      ...(birthAlarm ? { birthAlarm } : {}),
      messages,
      cleaned,
    };
  });
  return Response.json(result);
}
