// Saves the right reminders for one animal. Relative imports only, so the
// backfill and seed scripts can use it outside Next.js.
import type { Prisma } from "../generated/prisma/client";
import { todayInNigeria, type AnimalTypeValue, type SexValue } from "./animals";
import { diffReminders, planReminders, type ReminderTypeValue } from "./reminders";

type Tx = Prisma.TransactionClient;

export type LockedAnimal = {
  id: string;
  userId: string;
  type: AnimalTypeValue;
  sex: SexValue;
  dateOfBirth: Date;
  dobIsEstimated: boolean;
};

/*
 * Every change to an animal's events runs inside a transaction that first locks the
 * animal's row (SELECT ... FOR UPDATE), so two changes at once cannot create duplicate
 * reminders. Each lock function also checks the animal belongs to the farmer and returns
 * what the action needs, so the action does not have to look the animal up separately.
 * That keeps every save to as few round trips to the database as possible.
 */

/** Locks an animal. With `userId`, only if it belongs to that farmer. */
export async function lockAnimal(tx: Tx, animalId: string, userId?: string): Promise<LockedAnimal | null> {
  const rows = userId
    ? await tx.$queryRaw<LockedAnimal[]>`
        SELECT "id", "userId", "type"::text AS "type", "sex"::text AS "sex", "dateOfBirth", "dobIsEstimated"
        FROM "Animal" WHERE "id" = ${animalId} AND "userId" = ${userId} FOR UPDATE`
    : await tx.$queryRaw<LockedAnimal[]>`
        SELECT "id", "userId", "type"::text AS "type", "sex"::text AS "sex", "dateOfBirth", "dobIsEstimated"
        FROM "Animal" WHERE "id" = ${animalId} FOR UPDATE`;
  return rows[0] ?? null;
}

/** Locks the animal an event belongs to, if the farmer owns it. */
export async function lockAnimalOfEvent(tx: Tx, eventId: string, userId: string): Promise<LockedAnimal | null> {
  const rows = await tx.$queryRaw<LockedAnimal[]>`
    SELECT a."id", a."userId", a."type"::text AS "type", a."sex"::text AS "sex", a."dateOfBirth", a."dobIsEstimated"
    FROM "Animal" a JOIN "BreedingEvent" e ON e."animalId" = a."id"
    WHERE e."id" = ${eventId} AND a."userId" = ${userId}
    FOR UPDATE OF a`;
  return rows[0] ?? null;
}

export type LockedReminder = LockedAnimal & {
  reminderStatus: string;
  reminderType: ReminderTypeValue;
  /** The event recorded by answering this reminder, if any. */
  resultEventId: string | null;
  /** Set when "Has she given birth?" was answered "Not yet". */
  snoozedUntil: Date | null;
};

/** Locks the animal a reminder belongs to, if the farmer owns it, and returns the reminder's details. */
export async function lockAnimalOfReminder(
  tx: Tx,
  reminderId: string,
  userId: string,
): Promise<LockedReminder | null> {
  const rows = await tx.$queryRaw<LockedReminder[]>`
    SELECT a."id", a."userId", a."type"::text AS "type", a."sex"::text AS "sex", a."dateOfBirth", a."dobIsEstimated",
           r."status"::text AS "reminderStatus", r."type"::text AS "reminderType", r."resultEventId", r."snoozedUntil"
    FROM "Animal" a JOIN "Reminder" r ON r."animalId" = a."id"
    WHERE r."id" = ${reminderId} AND a."userId" = ${userId}
    FOR UPDATE OF a`;
  return rows[0] ?? null;
}

/**
 * Brings a locked animal's saved reminders in line with her events.
 * Reads her events and reminders in one joined query, then writes only what changed.
 */
export async function syncLockedAnimal(
  tx: Tx,
  animal: Pick<LockedAnimal, "id" | "type" | "sex">,
  todayIso: string = todayInNigeria(),
): Promise<void> {
  const data = await tx.animal.findUnique({
    where: { id: animal.id },
    select: {
      breedingEvents: { select: { id: true, type: true, date: true, createdAt: true } },
      reminders: {
        where: { status: { in: ["PENDING", "DONE"] } },
        select: { id: true, type: true, dueDate: true, status: true, sourceEventId: true },
      },
    },
  });
  if (!data) return;

  const plan = animal.sex === "FEMALE" ? planReminders(data.breedingEvents, animal.type) : [];
  const { cancelIds, create } = diffReminders(plan, data.reminders, todayIso, animal.type);

  if (cancelIds.length > 0) {
    await tx.reminder.updateMany({
      where: { id: { in: cancelIds }, status: "PENDING" },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
  }
  if (create.length > 0) {
    await tx.reminder.createMany({
      data: create.map((r) => ({
        animalId: animal.id,
        type: r.type,
        dueDate: new Date(`${r.dueDate}T00:00:00Z`),
        sourceEventId: r.sourceEventId,
      })),
    });
  }
}

/** Locks an animal and syncs its reminders. Used by scripts. */
export async function syncReminders(tx: Tx, animalId: string, todayIso: string = todayInNigeria()): Promise<void> {
  const animal = await lockAnimal(tx, animalId);
  if (animal) await syncLockedAnimal(tx, animal, todayIso);
}
