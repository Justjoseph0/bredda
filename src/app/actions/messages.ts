"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { requireUser } from "@/lib/session";

// Close a message from Bredda on Today: it stops showing there, and stays behind the bell.
async function closeMessageImpl(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!/^[\w-]{1,40}$/.test(id)) return;
  const user = await requireUser();
  await prisma.farmerMessage.updateMany({ where: { id, userId: user.id, dismissedAt: null }, data: { dismissedAt: new Date() } });
  revalidatePath("/today");
}

export async function closeMessage(formData: FormData): Promise<void> {
  return measure("action closeMessage", () => closeMessageImpl(formData));
}
