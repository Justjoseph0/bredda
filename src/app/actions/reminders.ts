"use server";

import { measure } from "@/lib/perf";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { lockAnimalOfReminder, syncLockedAnimal } from "@/lib/reminder-sync";
import { requireUser } from "@/lib/session";

export type ReminderResult = { ok: true } | { ok: false; error: string };

function refresh(animalId: string) {
  revalidatePath("/today");
  revalidatePath(`/animals/${animalId}`);
}

async function markReminderDoneImpl(reminderId: string): Promise<ReminderResult> {
  const user = await requireUser();
  // One statement: only this farmer's reminder, and only if it is still open.
  const done = await prisma.reminder.updateManyAndReturn({
    where: { id: reminderId, status: "PENDING", animal: { userId: user.id } },
    data: { status: "DONE", completedAt: new Date() },
    select: { animalId: true },
  });
  if (done.length === 0) return { ok: false, error: "This reminder is no longer open." };
  refresh(done[0].animalId);
  return { ok: true };
}

/** For a mistaken tap on "Done". */
async function undoReminderDoneImpl(reminderId: string): Promise<ReminderResult> {
  const user = await requireUser();
  const animalId = await prisma.$transaction(async (tx) => {
    // Checks the reminder belongs to this farmer, and locks the animal.
    const animal = await lockAnimalOfReminder(tx, reminderId, user.id);
    if (!animal || animal.reminderStatus !== "DONE") return null;
    await tx.reminder.update({
      where: { id: reminderId },
      data: { status: "PENDING", completedAt: null },
      select: { id: true },
    });
    // If the animal's events changed since, this cancels the reopened reminder.
    await syncLockedAnimal(tx, animal);
    return animal.id;
  });
  if (!animalId) return { ok: false, error: "This reminder cannot be undone." };
  refresh(animalId);
  return { ok: true };
}

export async function markReminderDone(reminderId: string): Promise<ReminderResult> {
  return measure("action markReminderDone", () => markReminderDoneImpl(reminderId));
}

export async function undoReminderDone(reminderId: string): Promise<ReminderResult> {
  return measure("action undoReminderDone", () => undoReminderDoneImpl(reminderId));
}
