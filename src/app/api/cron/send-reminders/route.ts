import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { deleteOldCounters } from "@/lib/rate-limit";
import { todayInNigeria } from "@/lib/animals";
import { sendDueReminders } from "@/lib/send-reminders";
import { smsMode } from "@/lib/sms";

// Vercel Cron calls this every day at 06:00 UTC (07:00 in Lagos). See vercel.json.
export const maxDuration = 300;

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  // Without a secret the route is closed to everyone.
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export async function GET(request: Request) {
  await connection();
  if (!authorized(request.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = todayInNigeria();
  const summary = await measure("cron send-reminders", () => sendDueReminders(prisma, today));
  console.log(`Reminder SMS run for ${today} (${smsMode()}):`, JSON.stringify(summary));

  // Old rate-limit counters and sign-up codes are no longer needed.
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60_000);
  const cleaned = {
    counters: await deleteOldCounters(prisma),
    signupCodes: (await prisma.signupCode.deleteMany({ where: { createdAt: { lt: twoDaysAgo } } })).count,
  };
  return Response.json({ date: today, mode: smsMode(), ...summary, cleaned });
}
