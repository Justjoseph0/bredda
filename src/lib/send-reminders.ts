// The daily reminder SMS job. Relative imports only, so a script can run it too.
import { Prisma, type PrismaClient } from "../generated/prisma/client";
import { toIsoDate } from "./animals";
import { buildReminderSms } from "./reminder-sms";
import { recordSms, sendSms } from "./sms";

export type SendSummary = {
  farmers: number;
  sent: number;
  failed: number;
  logged: number;
  reminders: number;
  /** Farmers skipped because another run had already claimed their reminders. */
  skipped: number;
};

const CONCURRENCY = 5;

/**
 * Sends one SMS per farmer listing their pending reminders that are due today or
 * earlier and have not been sent yet.
 *
 * Each farmer's reminders are first claimed by setting sentAt in a single UPDATE that
 * only touches rows still unsent. If the job runs twice at once, the second run claims
 * nothing and sends nothing. If an SMS fails, the claim is undone so the next run retries.
 * One farmer failing never stops the others.
 */
export async function sendDueReminders(prisma: PrismaClient, todayIso: string): Promise<SendSummary> {
  const due = await prisma.reminder.findMany({
    where: {
      status: "PENDING",
      sentAt: null,
      dueDate: { lte: new Date(`${todayIso}T00:00:00Z`) },
      // Not while it waits to be asked again ("Not sure", "Not yet").
      OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: new Date(`${todayIso}T00:00:00Z`) } }],
      // Farmers who log in only with Google have no number to text.
      animal: { user: { reminderSmsEnabled: true, phone: { not: null } } },
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      type: true,
      dueDate: true,
      animal: {
        select: {
          id: true,
          name: true,
          tagNumber: true,
          type: true,
          user: { select: { id: true, phone: true } },
        },
      },
    },
  });

  const byFarmer = new Map<string, { phone: string; reminders: typeof due }>();
  for (const r of due) {
    if (!r.animal.user.phone) continue;
    const f = byFarmer.get(r.animal.user.id) ?? { phone: r.animal.user.phone, reminders: [] };
    f.reminders.push(r);
    byFarmer.set(r.animal.user.id, f);
  }

  const summary: SendSummary = { farmers: 0, sent: 0, failed: 0, logged: 0, reminders: 0, skipped: 0 };
  const farmers = [...byFarmer.entries()];

  async function handleFarmer([userId, farmer]: (typeof farmers)[number]) {
    const ids = farmer.reminders.map((r) => r.id);
    let claimed: string[] = [];
    let wentOut = false;
    try {
      const rows = await prisma.$queryRaw<{ id: string }[]>`
        UPDATE "Reminder"
        SET "sentAt" = now(), "updatedAt" = now()
        WHERE "id" IN (${Prisma.join(ids)}) AND "sentAt" IS NULL AND "status" = 'PENDING'
        RETURNING "id"`;
      claimed = rows.map((r) => r.id);
      if (claimed.length === 0) {
        summary.skipped++;
        return;
      }

      const mine = farmer.reminders.filter((r) => claimed.includes(r.id));
      const message = buildReminderSms(
        mine.map((r) => ({ type: r.type, dueDate: toIsoDate(r.dueDate), animal: r.animal })),
        todayIso,
      );
      const result = await sendSms(farmer.phone, message);
      wentOut = result.status !== "FAILED";
      const logId = await recordSms(prisma, {
        userId,
        phone: farmer.phone,
        purpose: "REMINDERS",
        message,
        result,
      });

      if (result.status === "FAILED") {
        await prisma.reminder.updateMany({ where: { id: { in: claimed } }, data: { sentAt: null } });
        summary.failed++;
      } else {
        await prisma.reminder.updateMany({ where: { id: { in: claimed } }, data: { smsLogId: logId } });
        if (result.status === "SENT") summary.sent++;
        else summary.logged++;
        summary.reminders += claimed.length;
      }
      summary.farmers++;
    } catch (e) {
      // Something broke for this farmer (database or code): release the claim and carry on.
      summary.failed++;
      summary.farmers++;
      console.error(`Reminder SMS for farmer ${userId} failed:`, e);
      // If the SMS already went out, keep the claim so it is not sent twice.
      if (claimed.length > 0 && !wentOut) {
        await prisma.reminder
          .updateMany({ where: { id: { in: claimed } }, data: { sentAt: null } })
          .catch(() => {});
      }
    }
  }

  // A few farmers at a time keeps the job quick without flooding Termii.
  for (let i = 0; i < farmers.length; i += CONCURRENCY) {
    await Promise.all(farmers.slice(i, i + CONCURRENCY).map(handleFarmer));
  }
  return summary;
}
