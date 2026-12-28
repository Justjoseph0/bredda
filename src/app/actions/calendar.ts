"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { requireUser } from "@/lib/session";

// "I deleted them": the farmer removed the old birth dates from the phone calendar.
async function clearOldCalendarDatesImpl(formData: FormData): Promise<void> {
  const ids = formData.getAll("id").filter((v): v is string => typeof v === "string").slice(0, 20);
  if (!ids.length) return;
  const user = await requireUser();
  await prisma.birthCalendar.updateMany({
    where: { id: { in: ids }, clearedAt: null, animal: { userId: user.id } },
    data: { clearedAt: new Date() },
  });
  revalidatePath("/today");
  revalidatePath("/animals/[id]", "page");
}

export async function clearOldCalendarDates(formData: FormData): Promise<void> {
  return measure("action clearOldCalendarDates", () => clearOldCalendarDatesImpl(formData));
}
