"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { syncReminders } from "@/lib/reminder-sync";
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
  if (!ANIMAL_TYPES.includes(v.type as AnimalTypeValue)) return "Please choose pig, goat or cattle.";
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

export async function createAnimal(
  _prev: AnimalFormState,
  formData: FormData,
): Promise<AnimalFormState> {
  const user = await requireUser();
  const values = readValues(formData);
  const parsed = parseAnimal(values);
  if (typeof parsed === "string") return { error: parsed, values };

  try {
    await prisma.animal.create({ data: { ...parsed, userId: user.id } });
  } catch (e) {
    if (isDuplicateTag(e)) return { error: DUPLICATE_TAG, values };
    throw e;
  }
  revalidatePath("/animals");
  redirect("/animals");
}

export async function updateAnimal(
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
    const count = await prisma.$transaction(async (tx) => {
      const result = await tx.animal.updateMany({
        where: { id, userId: user.id },
        data: parsed,
      });
      // Reminders depend on the animal's kind and sex, so keep them in step with any change.
      if (result.count > 0) await syncReminders(tx, id);
      return result.count;
    });
    if (count === 0) return { error: "This animal was not found. It may have been deleted.", values };
  } catch (e) {
    if (isDuplicateTag(e)) return { error: DUPLICATE_TAG, values };
    throw e;
  }
  revalidatePath("/today");
  revalidatePath("/animals");
  redirect(`/animals/${id}`);
}

export async function deleteAnimal(id: string): Promise<void> {
  const user = await requireUser();
  // Its events and reminders are deleted with it by the database.
  await prisma.animal.deleteMany({ where: { id, userId: user.id } });
  revalidatePath("/today");
  revalidatePath("/animals");
  redirect("/animals");
}
