"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { syncReminders } from "@/lib/reminder-sync";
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

function refresh(animalId: string) {
  revalidatePath("/today");
  revalidatePath("/animals");
  revalidatePath(`/animals/${animalId}`);
}

export async function logBreedingEvent(input: LogEventInput): Promise<ActionResult> {
  const user = await requireUser();

  if (!EVENT_TYPES.includes(input.type as EventTypeValue)) {
    return { ok: false, error: "Please choose what happened." };
  }
  const type = input.type as EventTypeValue;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, error: "Please choose a date." };
  if (input.date > todayInNigeria()) return { ok: false, error: "The date cannot be in the future." };

  const animal = await prisma.animal.findFirst({
    where: { id: input.animalId, userId: user.id },
    select: { id: true, sex: true, type: true, dateOfBirth: true, dobIsEstimated: true },
  });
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
    if (type !== "SERVED") return { ok: false, error: "A male can only be picked for “Served”." };
    const sire = await prisma.animal.findFirst({
      where: { id: input.sireId, userId: user.id, sex: "MALE", type: animal.type },
      select: { id: true },
    });
    if (!sire) return { ok: false, error: "Please pick one of your own males of the same kind." };
    sireId = sire.id;
  }

  await prisma.$transaction(async (tx) => {
    await tx.breedingEvent.create({
      data: {
        animalId: animal.id,
        type,
        date: new Date(`${input.date}T00:00:00Z`),
        sireId,
        source: "MANUAL",
      },
    });
    await syncReminders(tx, animal.id);
  });
  refresh(animal.id);
  return { ok: true };
}

export async function deleteBreedingEvent(eventId: string): Promise<ActionResult> {
  const user = await requireUser();
  // The relation filter makes sure the event belongs to one of this farmer's animals.
  const event = await prisma.breedingEvent.findFirst({
    where: { id: eventId, animal: { userId: user.id } },
    select: { id: true, animalId: true },
  });
  if (!event) return { ok: false, error: "This event was not found. It may already be deleted." };

  await prisma.$transaction(async (tx) => {
    await tx.breedingEvent.delete({ where: { id: event.id } });
    // Reminders from the deleted event are cancelled, and earlier events take over again.
    await syncReminders(tx, event.animalId);
  });
  refresh(event.animalId);
  return { ok: true };
}

