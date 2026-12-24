// Deleting a farmer's account, shared by scripts/delete-account.ts and the admin. Relative imports
// only, so the script can use it. Everything the account owns goes with it (onDelete: Cascade),
// and so does everything saved for its phone number: SMS records, codes and try counters.
import type { Prisma, PrismaClient } from "../generated/prisma/client";

export type DeleteTarget = { userId: string | null; phone: string | null };

const whereMine = (t: DeleteTarget) => (t.userId ? { userId: t.userId } : { userId: "-" });
const whereNumber = (t: DeleteTarget) => (t.phone ? { phone: t.phone } : { phone: "-" });

/** How much will go, to show before anything is deleted. */
export async function deletionCounts(db: PrismaClient | Prisma.TransactionClient, t: DeleteTarget) {
  const mine = whereMine(t);
  const byPhone = whereNumber(t);
  const [animals, breedingRecords, reminders, logins, phonesForReminders, phoneReminderRecords, phoneReminderDeliveries, smsRecords, codes1, codes2, codes3, tryCounters] =
    await Promise.all([
      db.animal.count({ where: mine }),
      db.breedingEvent.count({ where: { animal: mine } }),
      db.reminder.count({ where: { animal: mine } }),
      db.session.count({ where: mine }),
      db.pushSubscription.count({ where: mine }),
      db.pushSend.count({ where: mine }),
      db.pushDelivery.count({ where: mine }),
      db.smsLog.count({ where: { OR: [mine, byPhone] } }),
      db.phoneVerification.count({ where: { OR: [mine, byPhone] } }),
      db.pinResetCode.count({ where: mine }),
      db.signupCode.count({ where: byPhone }),
      t.phone ? db.rateLimit.count({ where: { key: { endsWith: `:${t.phone}` } } }) : Promise.resolve(0),
    ]);
  return {
    animals,
    breedingRecords,
    reminders,
    logins,
    phonesForReminders,
    phoneReminderRecords,
    phoneReminderDeliveries,
    smsRecords,
    codeRequests: codes1 + codes2 + codes3,
    tryCounters,
  };
}

/** Deletes it all inside the caller's transaction. Returns how many SMS records went. */
export async function deleteAccountIn(tx: Prisma.TransactionClient, t: DeleteTarget): Promise<number> {
  const mine = whereMine(t);
  const byPhone = whereNumber(t);
  const sms = (await tx.smsLog.deleteMany({ where: { OR: [mine, byPhone] } })).count;
  await tx.phoneVerification.deleteMany({ where: { OR: [mine, byPhone] } });
  await tx.signupCode.deleteMany({ where: byPhone });
  if (t.phone) await tx.rateLimit.deleteMany({ where: { key: { endsWith: `:${t.phone}` } } });
  if (t.userId) await tx.user.delete({ where: { id: t.userId } });
  return sms;
}
