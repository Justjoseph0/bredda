import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { cronAuthorized } from "@/lib/cron-auth";
import { measure } from "@/lib/perf";
import { todayInNigeria } from "@/lib/animals";
import { sendDueReminders } from "@/lib/send-reminders";
import { termiiReady } from "@/lib/verification";

// The reminder SMS. Vercel Cron calls this every day at 06:00 UTC (07:00 in Lagos). See vercel.json.
export const maxDuration = 300;

export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = todayInNigeria();
  // No SMS service set up: do nothing at all. Nothing is sent, nothing is logged, and no
  // reminder is marked as sent, so they all still go out once SMS is set up.
  if (!termiiReady()) {
    return Response.json({ date: today, skipped: "SMS is not set up" });
  }

  const summary = await measure("cron send-reminders", () => sendDueReminders(prisma, today));
  console.log(`Reminder SMS run for ${today}:`, JSON.stringify(summary));
  return Response.json({ date: today, ...summary });
}
