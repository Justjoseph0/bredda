// Saves the right reminders for one animal. Relative imports only, so the
// backfill script can use it outside Next.js.
import type { Prisma } from "../generated/prisma/client";
import { todayInNigeria } from "./animals";
import { diffReminders, planReminders } from "./reminders";

/**
 * Brings an animal's saved reminders in line with her events.
 * Call it inside the same transaction as any change to her events or details,
 * so reminders are never left out of date.
 */
export async function syncReminders(
  tx: Prisma.TransactionClient,
  animalId: string,
  todayIso: string = todayInNigeria(),
): Promise<void> {
  // Lock the animal row so two changes at once cannot create duplicate reminders.
  await tx.$queryRaw`SELECT 1 FROM "Animal" WHERE "id" = ${animalId} FOR UPDATE`;

  const animal = await tx.animal.findUnique({
    where: { id: animalId },
    select: {
      type: true,
      sex: true,
      breedingEvents: { select: { id: true, type: true, date: true, createdAt: true } },
      reminders: {
        where: { status: { in: ["PENDING", "DONE"] } },
        select: { id: true, type: true, dueDate: true, status: true, sourceEventId: true },
      },
    },
  });
  if (!animal) return;

  const plan = animal.sex === "FEMALE" ? planReminders(animal.breedingEvents, animal.type) : [];
  const { cancelIds, create } = diffReminders(plan, animal.reminders, todayIso);

  if (cancelIds.length > 0) {
    await tx.reminder.updateMany({
      where: { id: { in: cancelIds }, status: "PENDING" },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
  }
  if (create.length > 0) {
    await tx.reminder.createMany({
      data: create.map((r) => ({
        animalId,
        type: r.type,
        dueDate: new Date(`${r.dueDate}T00:00:00Z`),
        sourceEventId: r.sourceEventId,
      })),
    });
  }
}
