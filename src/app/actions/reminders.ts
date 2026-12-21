"use server";

import { measure } from "@/lib/perf";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { lockAnimalOfReminder, syncLockedAnimal } from "@/lib/reminder-sync";
import { requireUser } from "@/lib/session";
import { todayInNigeria } from "@/lib/animals";
import { eventForAnswer, type ReminderAnswer } from "@/lib/reminders";

export type ReminderResult = { ok: true } | { ok: false; error: string };

const ANSWERS: readonly ReminderAnswer[] = ["YES", "NO", "NOT_SURE"];

function refresh(animalId: string) {
  revalidatePath("/today");
  revalidatePath("/animals");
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

/**
 * Marks a check done with the farmer's answer. When the answer means something
 * happened ("Is she on heat?" Yes), the matching event is recorded for today, exactly
 * as if it was added on her page, and her reminders are brought up to date.
 */
async function answerReminderImpl(reminderId: string, answer: ReminderAnswer): Promise<ReminderResult> {
  const user = await requireUser();
  if (!ANSWERS.includes(answer)) return { ok: false, error: "Please choose an answer." };

  const animalId = await prisma.$transaction(async (tx) => {
    // Checks the reminder belongs to this farmer, and locks the animal.
    const animal = await lockAnimalOfReminder(tx, reminderId, user.id);
    if (!animal || animal.reminderStatus !== "PENDING") return null;

    const eventType = animal.sex === "FEMALE" ? eventForAnswer(animal.reminderType, answer) : null;
    let resultEventId: string | null = null;
    if (eventType) {
      const today = todayInNigeria();
      const event = await tx.breedingEvent.create({
        data: { animalId: animal.id, type: eventType, date: new Date(`${today}T00:00:00Z`), source: "MANUAL" },
        select: { id: true },
      });
      resultEventId = event.id;
    }

    // Done first, so the sync below keeps this reminder instead of cancelling it.
    await tx.reminder.update({
      where: { id: reminderId },
      data: { status: "DONE", completedAt: new Date(), resultEventId },
      select: { id: true },
    });
    if (resultEventId) await syncLockedAnimal(tx, animal);
    return animal.id;
  });

  if (!animalId) return { ok: false, error: "This reminder is no longer open." };
  refresh(animalId);
  return { ok: true };
}

/** For a mistaken tap on "Done". Also removes the event the answer recorded, if any. */
async function undoReminderDoneImpl(reminderId: string): Promise<ReminderResult> {
  const user = await requireUser();
  const animalId = await prisma.$transaction(async (tx) => {
    // Checks the reminder belongs to this farmer, and locks the animal.
    const animal = await lockAnimalOfReminder(tx, reminderId, user.id);
    if (!animal || animal.reminderStatus !== "DONE") return null;
    if (animal.resultEventId) {
      // Reminders worked out from that event lose their source and are cancelled by the sync.
      await tx.breedingEvent.deleteMany({ where: { id: animal.resultEventId, animalId: animal.id } });
    }
    await tx.reminder.update({
      where: { id: reminderId },
      data: { status: "PENDING", completedAt: null, resultEventId: null },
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

export async function answerReminder(reminderId: string, answer: ReminderAnswer): Promise<ReminderResult> {
  return measure("action answerReminder", () => answerReminderImpl(reminderId, answer));
}

export async function undoReminderDone(reminderId: string): Promise<ReminderResult> {
  return measure("action undoReminderDone", () => undoReminderDoneImpl(reminderId));
}
