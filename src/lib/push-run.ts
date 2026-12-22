// The daily phone reminder jobs: about 7am and about 6pm in Nigeria (vercel.json). Relative
// imports only, so a script can run them too. They never read or change anything about SMS.
import { Prisma, type PrismaClient } from "../generated/prisma/client";
import { addDays } from "./breeding";
import { buildPushMessage, type PushSlotValue } from "./push-messages";
import { pushConfig, sendToPhone } from "./push";

export type PushRunSummary = {
  farmers: number;
  sent: number;
  /** Farmers with nothing to say in this slot. */
  nothingToSend: number;
  /** Farmers who already had this slot's message today (the job ran twice). */
  alreadySent: number;
  phonesSent: number;
  phonesGone: number;
  phonesFailed: number;
};

/** How long a push service keeps a message for a phone that is off. */
const TTL_SECONDS: Record<PushSlotValue, number> = { MORNING: 6 * 3600, EVENING: 3 * 3600 };
const CONCURRENCY = 5;

const jobAnimal = {
  select: {
    id: true,
    name: true,
    tagNumber: true,
    type: true,
    breedingEvents: {
      select: { type: true, date: true, createdAt: true },
      orderBy: [{ date: "desc" as const }, { createdAt: "desc" as const }],
      take: 20,
    },
  },
};

/**
 * Sends this slot's message to every farmer with a phone signed up, at most once per farmer per
 * slot per day: the PushSend row is written first, and a second run finds it and sends nothing.
 * Only phones whose login is still valid get it. One farmer failing never stops the others.
 */
export async function runPushSlot(prisma: PrismaClient, slot: PushSlotValue, todayIso: string): Promise<PushRunSummary | null> {
  const found = pushConfig();
  if (!found) return null;
  const config = found;

  const phones = await prisma.pushSubscription.findMany({
    where: { session: { expiresAt: { gt: new Date() } } },
    select: { id: true, endpoint: true, p256dh: true, auth: true, userId: true },
  });
  const byFarmer = new Map<string, typeof phones>();
  for (const p of phones) byFarmer.set(p.userId, [...(byFarmer.get(p.userId) ?? []), p]);

  const summary: PushRunSummary = {
    farmers: byFarmer.size,
    sent: 0,
    nothingToSend: 0,
    alreadySent: 0,
    phonesSent: 0,
    phonesGone: 0,
    phonesFailed: 0,
  };
  const today = new Date(`${todayIso}T00:00:00Z`);

  async function handleFarmer([userId, farmerPhones]: [string, typeof phones]) {
    try {
      const [dueOrLate, comingUp] = await Promise.all([
        prisma.reminder.findMany({
          where: {
            animal: { userId },
            dueDate: { lte: today },
            OR: [{ status: "PENDING" }, { type: "BIRTH_DUE", status: "DONE", resultEventId: null }],
          },
          orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            type: true,
            dueDate: true,
            status: true,
            snoozedUntil: true,
            resultEventId: true,
            animal: jobAnimal,
          },
        }),
        prisma.reminder.findMany({
          where: {
            animal: { userId },
            status: "PENDING",
            dueDate: { gt: today, lte: new Date(`${addDays(todayIso, 6)}T00:00:00Z`) },
          },
          orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
          select: { id: true, type: true, dueDate: true, animal: jobAnimal },
        }),
      ]);

      const message = buildPushMessage(slot, todayIso, { dueOrLate, comingUp });
      if (!message) {
        summary.nothingToSend++;
        return;
      }

      // Claim this farmer's slot for today before sending anything.
      let sendId: string;
      try {
        const row = await prisma.pushSend.create({
          data: { userId, date: today, slot, ...message },
          select: { id: true },
        });
        sendId = row.id;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
          summary.alreadySent++;
          return;
        }
        throw e;
      }

      const payload = { title: message.title, body: message.body, url: message.url, tag: `bredda-${todayIso}-${slot.toLowerCase()}` };
      const results = await Promise.all(farmerPhones.map((p) => sendToPhone(prisma, config, p, payload, TTL_SECONDS[slot])));
      const sent = results.filter((r) => r === "sent").length;
      summary.phonesSent += sent;
      summary.phonesGone += results.filter((r) => r === "gone").length;
      summary.phonesFailed += results.filter((r) => r === "failed").length;
      summary.sent++;
      await prisma.pushSend.update({
        where: { id: sendId },
        data: { phonesSent: sent, phonesFailed: results.length - sent },
        select: { id: true },
      });
    } catch (e) {
      console.error(`Phone reminder (${slot}) for farmer ${userId} failed:`, e);
    }
  }

  const farmers = [...byFarmer.entries()];
  for (let i = 0; i < farmers.length; i += CONCURRENCY) {
    await Promise.all(farmers.slice(i, i + CONCURRENCY).map(handleFarmer));
  }
  return summary;
}

/** Old message records are only kept for a while, to look into problems. */
export async function deleteOldPushSends(prisma: PrismaClient): Promise<number> {
  const { count } = await prisma.pushSend.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - 60 * 24 * 3600_000) } },
  });
  return count;
}
