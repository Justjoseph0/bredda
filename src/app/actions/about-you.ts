"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { NAME_MAX, STATE_CHOICES } from "@/lib/states";

// "About you": an optional name and state. Asked once after the first animal (Save or Skip),
// and changed any time in Settings. Never needed for anything else.

/** Where to go afterwards: only Bredda's own animal pages and Settings. */
function safeNext(raw: FormDataEntryValue | null, fallback: string): string {
  const next = String(raw ?? "");
  return /^\/(animals(\/[A-Za-z0-9_-]+)?|settings(\?about=saved)?|today)$/.test(next) ? next : fallback;
}

export async function saveAboutYou(formData: FormData): Promise<void> {
  const user = await requireUser();
  const name = String(formData.get("name") ?? "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  const state = String(formData.get("state") ?? "");
  await prisma.user.update({
    where: { id: user.id },
    data: { name: name || null, state: STATE_CHOICES.includes(state) ? state : null, profileAskedAt: new Date() },
    select: { id: true },
  });
  redirect(safeNext(formData.get("next"), "/today"));
}

export async function skipAboutYou(formData: FormData): Promise<void> {
  const user = await requireUser();
  await prisma.user.updateMany({ where: { id: user.id, profileAskedAt: null }, data: { profileAskedAt: new Date() } });
  redirect(safeNext(formData.get("next"), "/today"));
}
