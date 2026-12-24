"use server";

import { measure } from "@/lib/perf";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { lockAnimal, syncLockedAnimal } from "@/lib/reminder-sync";
import { requireUser } from "@/lib/session";
import {
  ANIMAL_TYPES,
  SEXES,
  dobFromAge,
  todayInNigeria,
  type AnimalTypeValue,
  type SexValue,
} from "@/lib/animals";

export type AnimalFormValues = {
  name: string;
  tagNumber: string;
  type: string;
  sex: string;
  ageMode: "age" | "dob";
  dateOfBirth: string;
  ageYears: string;
  ageMonths: string;
};

export type AnimalFormState = {
  error?: string;
  values?: AnimalFormValues;
} | undefined;

type ParsedAnimal = {
  name: string | null;
  tagNumber: string | null;
  type: AnimalTypeValue;
  sex: SexValue;
  dateOfBirth: Date;
  dobIsEstimated: boolean;
};

function readValues(formData: FormData): AnimalFormValues {
  const get = (key: string) => String(formData.get(key) ?? "").trim();
  return {
    name: get("name"),
    tagNumber: get("tagNumber"),
    type: get("type"),
    sex: get("sex"),
    ageMode: get("ageMode") === "dob" ? "dob" : "age",
    dateOfBirth: get("dateOfBirth"),
    ageYears: get("ageYears"),
    ageMonths: get("ageMonths"),
  };
}

function parseAnimal(v: AnimalFormValues): ParsedAnimal | string {
  if (!v.name && !v.tagNumber) return "Please give the animal a name or a tag number.";
  if (v.name.length > 60) return "The name is too long.";
  if (v.tagNumber.length > 30) return "The tag number is too long.";
  if (!ANIMAL_TYPES.includes(v.type as AnimalTypeValue)) return "Please choose what animal it is.";
  if (!SEXES.includes(v.sex as SexValue)) return "Please choose male or female.";

  const today = todayInNigeria();
  let iso: string;
  if (v.ageMode === "dob") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)) return "Please enter the date of birth.";
    if (v.dateOfBirth > today) return "The date of birth cannot be in the future.";
    if (v.dateOfBirth < "1990-01-01") return "Please check the date of birth.";
    iso = v.dateOfBirth;
  } else {
    if (!v.ageYears && !v.ageMonths) return "Please enter the age in years, months, or both.";
    const years = v.ageYears ? Number(v.ageYears) : 0;
    const months = v.ageMonths ? Number(v.ageMonths) : 0;
    if (!Number.isInteger(years) || years < 0 || years > 30) return "Years must be a number from 0 to 30.";
    if (!Number.isInteger(months) || months < 0 || months > 11) return "Months must be a number from 0 to 11.";
    iso = dobFromAge(years, months, today);
  }

  return {
    name: v.name || null,
    tagNumber: v.tagNumber || null,
    type: v.type as AnimalTypeValue,
    sex: v.sex as SexValue,
    dateOfBirth: new Date(`${iso}T00:00:00Z`),
    dobIsEstimated: v.ageMode === "age",
  };
}

const DUPLICATE_TAG = "You already have an animal with this tag number.";

function isDuplicateTag(e: unknown) {
  return (e as { code?: string }).code === "P2002";
}

async function createAnimalImpl(
  _prev: AnimalFormState,
  formData: FormData,
): Promise<AnimalFormState> {
  const user = await requireUser();
  const values = readValues(formData);
  const parsed = parseAnimal(values);
  if (typeof parsed === "string") return { error: parsed, values };

  let id: string;
  try {
    ({ id } = await prisma.animal.create({ data: { ...parsed, userId: user.id }, select: { id: true } }));
  } catch (e) {
    if (isDuplicateTag(e)) return { error: DUPLICATE_TAG, values };
    throw e;
  }
  revalidatePath("/animals");
  // A new female opens on her own page, where the first thing she asks is
  // "When did you cross her?". Males go back to the list.
  const next = parsed.sex === "FEMALE" ? `/animals/${id}` : "/animals";
  // After the first animal, "About you" is asked once (with Skip) on the way there.
  const [count, me] = await Promise.all([
    prisma.animal.count({ where: { userId: user.id } }),
    prisma.user.findUnique({ where: { id: user.id }, select: { profileAskedAt: true } }),
  ]);
  redirect(count === 1 && me && !me.profileAskedAt ? `/about-you?next=${encodeURIComponent(next)}` : next);
}

async function updateAnimalImpl(
  id: string,
  _prev: AnimalFormState,
  formData: FormData,
): Promise<AnimalFormState> {
  const user = await requireUser();
  const values = readValues(formData);
  const parsed = parseAnimal(values);
  if (typeof parsed === "string") return { error: parsed, values };

  const current = await prisma.animal.findFirst({
    where: { id, userId: user.id },
    select: {
      type: true,
      sex: true,
      _count: { select: { breedingEvents: true, sireEvents: true } },
    },
  });
  if (!current) return { error: "This animal was not found. It may have been deleted.", values };
  // Breeding history depends on the animal's kind and sex, so lock them once there is history.
  const hasHistory = current._count.breedingEvents + current._count.sireEvents > 0;
  if (hasHistory && (current.type !== parsed.type || current.sex !== parsed.sex)) {
    return {
      error: "This animal has breeding history, so its kind and sex cannot be changed.",
      values,
    };
  }

  try {
    // Filtering by userId means a farmer can only ever change their own animals.
    // Reminders depend only on kind, sex and events, so they are rebuilt only when kind
    // or sex actually changed (possible only for animals without breeding history).
    const kindOrSexChanged = current.type !== parsed.type || current.sex !== parsed.sex;
    const count = kindOrSexChanged
      ? await prisma.$transaction(async (tx) => {
          const animal = await lockAnimal(tx, id, user.id);
          if (!animal) return 0;
          await tx.animal.update({ where: { id }, data: parsed, select: { id: true } });
          await syncLockedAnimal(tx, { id, type: parsed.type, sex: parsed.sex });
          return 1;
        })
      : (await prisma.animal.updateMany({ where: { id, userId: user.id }, data: parsed })).count;
    if (count === 0) return { error: "This animal was not found. It may have been deleted.", values };
  } catch (e) {
    if (isDuplicateTag(e)) return { error: DUPLICATE_TAG, values };
    throw e;
  }
  revalidatePath("/today");
  revalidatePath("/animals");
  redirect(`/animals/${id}`);
}

async function deleteAnimalImpl(id: string): Promise<void> {
  const user = await requireUser();
  // Its events and reminders are deleted with it by the database.
  await prisma.animal.deleteMany({ where: { id, userId: user.id } });
  revalidatePath("/today");
  revalidatePath("/animals");
  redirect("/animals");
}

export async function createAnimal(
  _prev: AnimalFormState,
  formData: FormData,
): Promise<AnimalFormState> {
  return measure("action createAnimal", () => createAnimalImpl(_prev, formData));
}

export async function updateAnimal(
  id: string,
  _prev: AnimalFormState,
  formData: FormData,
): Promise<AnimalFormState> {
  return measure("action updateAnimal", () => updateAnimalImpl(id, _prev, formData));
}

export async function deleteAnimal(id: string): Promise<void> {
  return measure("action deleteAnimal", () => deleteAnimalImpl(id));
}
