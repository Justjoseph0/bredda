"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { checkAccountPin } from "@/lib/account-pin";
import { prisma } from "@/lib/db";
import { googleConfig, startGoogle } from "@/lib/google";
import { measure } from "@/lib/perf";
import { requireUser } from "@/lib/session";

export type GoogleFormState = { error?: string; done?: string } | undefined;

// Settings → Add Google: the PIN first, then off to Google. The sign-in remembers which account
// it is for, so the callback adds Google only to this one.
async function addGoogleImpl(_prev: GoogleFormState, formData: FormData): Promise<GoogleFormState> {
  const user = await requireUser();
  if (!googleConfig()) return { error: "Google sign-in is not available right now." };
  if (user.googleEmail) return { error: "Google is already added." };
  const checked = await checkAccountPin(user.id, String(formData.get("pin") ?? ""));
  if (!checked.ok) return { error: checked.error };
  const url = await startGoogle(user.id);
  if (!url) return { error: "Too many tries. Please wait a few minutes and try again." };
  redirect(url);
}

// Settings → Remove Google: only while the phone number and PIN remain, and after the PIN.
async function removeGoogleImpl(_prev: GoogleFormState, formData: FormData): Promise<GoogleFormState> {
  const user = await requireUser();
  if (!user.phone) return { error: "Google is the only way into this account, so it cannot be removed." };
  const checked = await checkAccountPin(user.id, String(formData.get("pin") ?? ""));
  if (!checked.ok) return { error: checked.error };
  await prisma.user.updateMany({
    where: { id: user.id, phone: { not: null } },
    data: { googleSub: null, googleEmail: null },
  });
  revalidatePath("/settings");
  return { done: "Google is removed. Log in with your phone number and PIN." };
}

export async function addGoogle(prev: GoogleFormState, formData: FormData): Promise<GoogleFormState> {
  return measure("action addGoogle", () => addGoogleImpl(prev, formData));
}

export async function removeGoogle(prev: GoogleFormState, formData: FormData): Promise<GoogleFormState> {
  return measure("action removeGoogle", () => removeGoogleImpl(prev, formData));
}
