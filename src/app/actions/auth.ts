"use server";

import { measure } from "@/lib/perf";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { normalizeNigerianPhone } from "@/lib/phone";
import { hashPin, isValidPin, verifyAgainstDummy, verifyPin } from "@/lib/pin";
import { createSession, deleteSession } from "@/lib/session";

export type AuthFormState = {
  error?: string;
  /** Sent back so the phone box is not emptied after a mistake. */
  phone?: string;
} | undefined;

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const BAD_PHONE = "Please enter a Nigerian phone number, like 0803 123 4567.";
const BAD_PIN = "Your PIN must be exactly 4 numbers.";

async function signupImpl(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const rawPhone = String(formData.get("phone") ?? "");
  const pin = String(formData.get("pin") ?? "");
  const pinAgain = String(formData.get("pinAgain") ?? "");

  const phone = normalizeNigerianPhone(rawPhone);
  if (!phone) return { error: BAD_PHONE, phone: rawPhone };
  if (!isValidPin(pin)) return { error: BAD_PIN, phone: rawPhone };
  if (pin !== pinAgain) {
    return { error: "The two PINs are not the same. Please type them again.", phone: rawPhone };
  }

  const existing = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
  if (existing) {
    return { error: "This phone number already has an account. Please log in instead.", phone: rawPhone };
  }

  try {
    const user = await prisma.user.create({
      data: { phone, pinHash: await hashPin(pin) },
      select: { id: true },
    });
    await createSession(user.id);
  } catch (e) {
    // Two sign-ups with the same number at the same moment.
    if ((e as { code?: string }).code === "P2002") {
      return { error: "This phone number already has an account. Please log in instead.", phone: rawPhone };
    }
    throw e;
  }
  redirect("/today");
}

async function loginImpl(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const rawPhone = String(formData.get("phone") ?? "");
  const pin = String(formData.get("pin") ?? "");

  const phone = normalizeNigerianPhone(rawPhone);
  if (!phone) return { error: BAD_PHONE, phone: rawPhone };
  if (!isValidPin(pin)) return { error: BAD_PIN, phone: rawPhone };

  const wrong = { error: "Phone number or PIN is not correct.", phone: rawPhone };

  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user) {
    await verifyAgainstDummy(pin);
    return wrong;
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    return {
      error: `Too many wrong PINs. Please wait ${minutes} ${minutes === 1 ? "minute" : "minutes"} and try again, or tap “Forgot your PIN?”.`,
      phone: rawPhone,
    };
  }

  if (!(await verifyPin(pin, user.pinHash))) {
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { failedPinAttempts: { increment: 1 } },
      select: { failedPinAttempts: true },
    });
    if (updated.failedPinAttempts >= MAX_ATTEMPTS) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedPinAttempts: 0,
          lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000),
        },
      });
      return {
        error: `Too many wrong PINs. Please wait ${LOCK_MINUTES} minutes and try again, or tap “Forgot your PIN?”.`,
        phone: rawPhone,
      };
    }
    return wrong;
  }

  if (user.failedPinAttempts > 0 || user.lockedUntil) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedPinAttempts: 0, lockedUntil: null },
    });
  }
  await createSession(user.id);
  redirect("/today");
}

async function logoutImpl(): Promise<void> {
  await deleteSession();
  redirect("/");
}

export async function signup(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  return measure("action signup", () => signupImpl(_prev, formData));
}

export async function login(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  return measure("action login", () => loginImpl(_prev, formData));
}

export async function logout(): Promise<void> {
  return measure("action logout", () => logoutImpl());
}
