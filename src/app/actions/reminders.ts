"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { syncReminders } from "@/lib/reminder-sync";
import { requireUser } from "@/lib/session";

export type ReminderResult = { ok: true } | { ok: false; error: string };

function refresh(animalId: string) {
  revalidatePath("/today");
  revalidatePath(`/animals/${animalId}`);
}

export async function markReminderDone(reminderId: string): Promise<ReminderResult> {
  const user = await requireUser();
  const reminder = await prisma.reminder.findFirst({
    where: { id: reminderId, animal: { userId: user.id } },
    select: { id: true, animalId: true, status: true },
  });
  if (!reminder) return { ok: false, error: "This reminder was not found." };
  if (reminder.status !== "PENDING") return { ok: false, error: "This reminder is no longer open." };

  await prisma.reminder.update({
    where: { id: reminder.id },
    data: { status: "DONE", completedAt: new Date() },
  });
  refresh(reminder.animalId);
  return { ok: true };
}

/** For a mistaken tap on "Done". */
export async function undoReminderDone(reminderId: string): Promise<ReminderResult> {
  const user = await requireUser();
  const reminder = await prisma.reminder.findFirst({
    where: { id: reminderId, animal: { userId: user.id } },
    select: { id: true, animalId: true, status: true },
  });
  if (!reminder || reminder.status !== "DONE") return { ok: false, error: "This reminder cannot be undone." };

  await prisma.$transaction(async (tx) => {
    await tx.reminder.update({
      where: { id: reminder.id },
      data: { status: "PENDING", completedAt: null },
    });
    // If the animal's events changed since, this cancels the reopened reminder.
    await syncReminders(tx, reminder.animalId);
  });
  refresh(reminder.animalId);
  return { ok: true };
}
