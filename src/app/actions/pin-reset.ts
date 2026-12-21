"use server";

import { measure } from "@/lib/perf";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { normalizeNigerianPhone } from "@/lib/phone";
import { hashPin, hashResetCode, isValidPin, resetCodeMatches } from "@/lib/pin";
import { clientIp } from "@/lib/rate-limit";
import { createSession } from "@/lib/session";
import { recordSms, sendSms } from "@/lib/sms";
import {
  CODE_MINUTES,
  MAX_CODE_ATTEMPTS,
  NOT_AVAILABLE,
  Refused,
  newCode,
  reserveCodeSms,
  termiiReady,
} from "@/lib/verification";

export type RequestCodeState =
  | { step: "phone"; error?: string; phone?: string }
  | { step: "code"; phone: string }
  | undefined;

export type ResetPinState = { error?: string } | undefined;

const BAD_PHONE = "Please enter a Nigerian mobile number, like 0803 123 4567.";

/**
 * Step 1: send a 6-digit code by SMS.
 * The reply is the same whether or not the number has an account, so this page
 * cannot be used to find out who uses Bredda.
 */
async function requestPinResetImpl(_prev: RequestCodeState, formData: FormData): Promise<RequestCodeState> {
  const rawPhone = String(formData.get("phone") ?? "");
  // Without Termii no code can reach the farmer: say so instead of pretending.
  if (!termiiReady()) return { step: "phone", error: NOT_AVAILABLE, phone: rawPhone };
  const phone = normalizeNigerianPhone(rawPhone);
  if (!phone) return { step: "phone", error: BAD_PHONE, phone: rawPhone };

  const user = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
  if (!user) return { step: "code", phone: rawPhone };

  const code = newCode();
  const ip = await clientIp();
  const refused = await prisma.$transaction(async (tx) => {
    // The 60-second wait and the hourly, daily and app-wide limits, shared with sign-up.
    await reserveCodeSms(tx, phone, ip);

    // Only the newest code works.
    await tx.pinResetCode.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.pinResetCode.create({
      data: {
        userId: user.id,
        codeHash: hashResetCode(code),
        expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
      },
    });
    return null;
  }).catch((e) => {
    if (e instanceof Refused) return e.message;
    throw e;
  });

  if (refused) return { step: "phone", error: refused, phone: rawPhone };

  const message = `Bredda: your code to reset your PIN is ${code}. It expires in ${CODE_MINUTES} minutes. Never share this code.`;
  // Send after replying, so the page answers just as fast for numbers without an account.
  after(async () => {
    const result = await sendSms(phone, message);
    await recordSms(prisma, {
      userId: user.id,
      phone,
      purpose: "PIN_RESET",
      message: message.replace(code, "******"),
      result,
    });
  });

  return { step: "code", phone: rawPhone };
}

/** Step 2: check the code and set the new PIN. */
async function resetPinImpl(_prev: ResetPinState, formData: FormData): Promise<ResetPinState> {
  const phone = normalizeNigerianPhone(String(formData.get("phone") ?? ""));
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  const pin = String(formData.get("pin") ?? "");
  const pinAgain = String(formData.get("pinAgain") ?? "");

  if (!termiiReady()) return { error: NOT_AVAILABLE };
  if (!/^\d{6}$/.test(code)) return { error: "The code is 6 numbers. Please check the SMS." };
  if (!isValidPin(pin)) return { error: "Your new PIN must be exactly 4 numbers." };
  if (pin !== pinAgain) return { error: "The two PINs are not the same. Please type them again." };

  const wrong = { error: "That code is not correct, or it has expired. Check the SMS or ask for a new code." };
  if (!phone) return wrong;
  const user = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
  if (!user) return wrong;

  const latest = await prisma.pinResetCode.findFirst({
    where: { userId: user.id, usedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!latest || latest.expiresAt <= new Date() || latest.attempts >= MAX_CODE_ATTEMPTS) return wrong;

  if (!resetCodeMatches(code, latest.codeHash)) {
    const updated = await prisma.pinResetCode.update({
      where: { id: latest.id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    if (updated.attempts >= MAX_CODE_ATTEMPTS) {
      return { error: "Too many wrong codes. Please ask for a new code." };
    }
    return wrong;
  }

  const pinHash = await hashPin(pin);
  const used = await prisma.$transaction(async (tx) => {
    // Mark the code used only if nobody used it a moment ago.
    const claim = await tx.pinResetCode.updateMany({
      where: { id: latest.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claim.count === 0) return false;
    await tx.user.update({
      where: { id: user.id },
      data: { pinHash, failedPinAttempts: 0, lockedUntil: null },
    });
    // Log out every phone that was logged in with the old PIN.
    await tx.session.deleteMany({ where: { userId: user.id } });
    return true;
  });
  if (!used) return wrong;

  await createSession(user.id);
  redirect("/today");
}

export async function requestPinReset(_prev: RequestCodeState, formData: FormData): Promise<RequestCodeState> {
  return measure("action requestPinReset", () => requestPinResetImpl(_prev, formData));
}

export async function resetPin(_prev: ResetPinState, formData: FormData): Promise<ResetPinState> {
  return measure("action resetPin", () => resetPinImpl(_prev, formData));
}
