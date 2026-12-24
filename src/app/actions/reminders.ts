"use server";

import { measure } from "@/lib/perf";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { lockAnimalOfReminder, syncLockedAnimal } from "@/lib/reminder-sync";
import { requireUser } from "@/lib/session";
import { toIsoDate, todayInNigeria } from "@/lib/animals";
import { addDays, computeStatus, formatDate } from "@/lib/breeding";
import { ASK_AGAIN_DAYS, asksAboutBirth, eventForAnswer, serviceDateFor, type ReminderAnswer } from "@/lib/reminders";

export type ReminderResult = { ok: true } | { ok: false; error: string };

const ANSWERS: readonly ReminderAnswer[] = ["YES", "NO", "NOT_SURE", "NOT_YET"];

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
 * happened ("Is she on heat?" Yes), the matching event is recorded, exactly as if it was
 * added on her page, and her reminders are brought up to date. The event is dated today,
 * except a birth, which is dated `date` (the day the farmer picked).
 * "Not yet" (only for "Has she given birth?") keeps the job open and asks again tomorrow.
 * "Has she given birth?" can also be answered on a "Get ready for birth" job that was
 * already marked done, as long as her birth is overdue and her cycle is still open.
 */
async function answerReminderImpl(
  reminderId: string,
  answer: ReminderAnswer,
  date?: string,
): Promise<ReminderResult> {
  const user = await requireUser();
  if (!ANSWERS.includes(answer)) return { ok: false, error: "Please choose an answer." };
  const today = todayInNigeria();

  const result = await prisma.$transaction(async (tx): Promise<{ animalId: string } | { error: string }> => {
    // Checks the reminder belongs to this farmer, and locks the animal.
    const animal = await lockAnimalOfReminder(tx, reminderId, user.id);
    if (!animal) return { error: "This reminder is no longer open." };

    // For a birth reminder: is "Has she given birth?" being asked, and when was she served?
    let birthQuestion = false;
    let serviceIso: string | null = null;
    if (animal.reminderType === "BIRTH_DUE") {
      const data = await tx.animal.findUnique({
        where: { id: animal.id },
        select: {
          breedingEvents: { select: { type: true, date: true, createdAt: true } },
          reminders: { where: { id: reminderId }, select: { dueDate: true } },
        },
      });
      const dueIso = toIsoDate(data!.reminders[0].dueDate);
      const status = computeStatus(data!.breedingEvents, animal.type, today);
      birthQuestion = asksAboutBirth(
        { type: animal.reminderType, status: animal.reminderStatus, dueDate: dueIso, resultEventId: animal.resultEventId },
        status,
        animal.type,
        today,
      );
      serviceIso = serviceDateFor(dueIso, animal.type);
    }
    if (animal.reminderStatus !== "PENDING" && !birthQuestion) return { error: "This reminder is no longer open." };
    if (animal.reminderType === "BIRTH_DUE" && (answer === "YES" || answer === "NOT_YET") && !birthQuestion) {
      return { error: "This reminder is no longer open." };
    }

    if (answer === "NOT_YET") {
      if (animal.reminderType !== "BIRTH_DUE") return { error: "Please choose an answer." };
      await tx.reminder.update({
        where: { id: reminderId },
        // sentAt cleared: the SMS job asks again tomorrow too (it texts a job only while sentAt is empty).
        data: { snoozedUntil: new Date(`${addDays(today, 1)}T00:00:00Z`), sentAt: null },
        select: { id: true },
      });
      return { animalId: animal.id };
    }

    // "Not sure" on a pregnancy check: the job stays open and is asked again in 7 days.
    if (answer === "NOT_SURE" && animal.reminderType === "PREGNANCY_CHECK") {
      await tx.reminder.update({
        where: { id: reminderId },
        // sentAt cleared: the SMS job only texts a job once, and it must text this one again on the day.
        data: { snoozedUntil: new Date(`${addDays(today, ASK_AGAIN_DAYS.PREGNANCY_CHECK!)}T00:00:00Z`), sentAt: null },
        select: { id: true },
      });
      return { animalId: animal.id };
    }

    const eventType = animal.sex === "FEMALE" ? eventForAnswer(animal.reminderType, answer) : null;
    let resultEventId: string | null = null;
    if (eventType) {
      let iso = today;
      if (eventType === "GAVE_BIRTH") {
        // Same checks as recording "Gave birth" on her page.
        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Please choose the date she gave birth." };
        if (date > today) return { error: "The date cannot be in the future." };
        if (!animal.dobIsEstimated && date < toIsoDate(animal.dateOfBirth)) {
          return { error: "The date cannot be before the animal was born." };
        }
        if (serviceIso && date < serviceIso) {
          return { error: `The birth cannot be before she was crossed (${formatDate(serviceIso)}).` };
        }
        iso = date;
      }
      const event = await tx.breedingEvent.create({
        data: { animalId: animal.id, type: eventType, date: new Date(`${iso}T00:00:00Z`), source: "MANUAL" },
        select: { id: true },
      });
      resultEventId = event.id;
    }

    // Done first, so the sync below keeps this reminder instead of cancelling it.
    await tx.reminder.update({
      where: { id: reminderId },
      data: { status: "DONE", completedAt: new Date(), resultEventId, snoozedUntil: null },
      select: { id: true },
    });
    if (resultEventId) await syncLockedAnimal(tx, animal);
    return { animalId: animal.id };
  });

  if ("error" in result) return { ok: false, error: result.error };
  refresh(result.animalId);
  return { ok: true };
}

/**
 * For a mistaken answer. Reopens a done job and removes the event its answer recorded,
 * if any; or, after "Not yet" or "Not sure", shows the job again today.
 */
async function undoReminderDoneImpl(reminderId: string): Promise<ReminderResult> {
  const user = await requireUser();
  const animalId = await prisma.$transaction(async (tx) => {
    // Checks the reminder belongs to this farmer, and locks the animal.
    const animal = await lockAnimalOfReminder(tx, reminderId, user.id);
    if (!animal) return null;

    // After "Not yet" or "Not sure" (on an open job, or on "Get ready for birth" that was already done).
    if (animal.snoozedUntil && !animal.resultEventId) {
      await tx.reminder.update({ where: { id: reminderId }, data: { snoozedUntil: null }, select: { id: true } });
      return animal.id;
    }
    if (animal.reminderStatus !== "DONE") return null;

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

export async function answerReminder(
  reminderId: string,
  answer: ReminderAnswer,
  date?: string,
): Promise<ReminderResult> {
  return measure("action answerReminder", () => answerReminderImpl(reminderId, answer, date));
}

export async function undoReminderDone(reminderId: string): Promise<ReminderResult> {
  return measure("action undoReminderDone", () => undoReminderDoneImpl(reminderId));
}
