"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { requireUser } from "@/lib/session";

export type SettingsResult = { ok: true } | { ok: false; error: string };

// Only the morning reminder texts. Today screen reminders and Forgot PIN codes are not affected.
async function setReminderSmsImpl(enabled: boolean): Promise<SettingsResult> {
  if (typeof enabled !== "boolean") return { ok: false, error: "Something went wrong. Please try again." };
  const user = await requireUser();
  await prisma.user.update({ where: { id: user.id }, data: { reminderSmsEnabled: enabled }, select: { id: true } });
  revalidatePath("/settings");
  return { ok: true };
}

export async function setReminderSms(enabled: boolean): Promise<SettingsResult> {
  return measure("action setReminderSms", () => setReminderSmsImpl(enabled));
}

// The birth alarm: 3 urgent phone reminders a day around a birth. The ordinary reminders stay.
async function setBirthAlarmImpl(enabled: boolean): Promise<SettingsResult> {
  if (typeof enabled !== "boolean") return { ok: false, error: "Something went wrong. Please try again." };
  const user = await requireUser();
  await prisma.user.update({ where: { id: user.id }, data: { birthAlarm: enabled }, select: { id: true } });
  revalidatePath("/settings");
  return { ok: true };
}

export async function setBirthAlarm(enabled: boolean): Promise<SettingsResult> {
  return measure("action setBirthAlarm", () => setBirthAlarmImpl(enabled));
}
