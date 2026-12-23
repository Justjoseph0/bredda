"use server";

import { measure } from "@/lib/perf";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { lockAnimal, lockAnimalOfEvent, syncLockedAnimal } from "@/lib/reminder-sync";
import { requireUser } from "@/lib/session";
import { todayInNigeria, toIsoDate } from "@/lib/animals";
import { EVENT_TYPES, type EventTypeValue } from "@/lib/breeding";

export type LogEventInput = {
  animalId: string;
  type: string;
  date: string;
  sireId?: string | null;
};

export type ActionResult = { ok: true } | { ok: false; error: string };
/** A saved event also tells the page its id, so the page can offer Undo. */
export type LogResult = { ok: true; eventId: string } | { ok: false; error: string };

function refresh(animalId: string) {
  revalidatePath("/today");
  revalidatePath("/animals");
  revalidatePath(`/animals/${animalId}`);
}

async function logBreedingEventImpl(input: LogEventInput): Promise<LogResult> {
  const user = await requireUser();

  if (!EVENT_TYPES.includes(input.type as EventTypeValue)) {
    return { ok: false, error: "Please choose what happened." };
  }
  const type = input.type as EventTypeValue;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, error: "Please choose a date." };
  if (input.date > todayInNigeria()) return { ok: false, error: "The date cannot be in the future." };

  const date = new Date(`${input.date}T00:00:00Z`);

  // One transaction: lock and check the animal, add the event, bring reminders up to date.
  const result = await prisma.$transaction(async (tx): Promise<LogResult> => {
    const animal = await lockAnimal(tx, input.animalId, user.id);
    if (!animal) return { ok: false, error: "This animal was not found. It may have been deleted." };
    if (animal.sex !== "FEMALE") {
      return { ok: false, error: "Breeding events can only be added to female animals." };
    }
    // An estimated birth date can be a little off, so only check exact ones.
    if (!animal.dobIsEstimated && input.date < toIsoDate(animal.dateOfBirth)) {
      return { ok: false, error: "The date cannot be before the animal was born." };
    }

    let sireId: string | null = null;
    if (input.sireId) {
      if (type !== "SERVED") return { ok: false, error: "A male can only be picked for “Crossed”." };
      const sire = await tx.animal.findFirst({
        where: { id: input.sireId, userId: user.id, sex: "MALE", type: animal.type },
        select: { id: true },
      });
      if (!sire) return { ok: false, error: "Please pick one of your own males of the same kind." };
      sireId = sire.id;
    }

    const event = await tx.breedingEvent.create({
      data: { animalId: animal.id, type, date, sireId, source: "MANUAL" },
      select: { id: true },
    });
    await syncLockedAnimal(tx, animal);
    return { ok: true, eventId: event.id };
  });

  if (result.ok) refresh(input.animalId);
  return result;
}

async function deleteBreedingEventImpl(eventId: string): Promise<ActionResult> {
  const user = await requireUser();
  const animalId = await prisma.$transaction(async (tx) => {
    // Checks the event belongs to one of this farmer's animals, and locks that animal.
    const animal = await lockAnimalOfEvent(tx, eventId, user.id);
    if (!animal) return null;
    await tx.breedingEvent.delete({ where: { id: eventId }, select: { id: true } });
    // Reminders from the deleted event are cancelled, and earlier events take over again.
    await syncLockedAnimal(tx, animal);
    return animal.id;
  });
  if (!animalId) return { ok: false, error: "This event was not found. It may already be deleted." };
  refresh(animalId);
  return { ok: true };
}


export async function logBreedingEvent(input: LogEventInput): Promise<LogResult> {
  return measure("action logBreedingEvent", () => logBreedingEventImpl(input));
}

export async function deleteBreedingEvent(eventId: string): Promise<ActionResult> {
  return measure("action deleteBreedingEvent", () => deleteBreedingEventImpl(eventId));
}
