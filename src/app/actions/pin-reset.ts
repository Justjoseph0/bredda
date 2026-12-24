"use server";

import { measure } from "@/lib/perf";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { normalizeNigerianPhone } from "@/lib/phone";
import { hashPin, isValidPin } from "@/lib/pin";
import { BLOCKED_MESSAGE, BLOCKED_WHATSAPP_TEXT } from "@/lib/blocked";
import { NOT_AVAILABLE, supportWhatsAppLink } from "@/lib/verification";
import { checkPhoneCode, claimCode, codeReply, codeStatus, latestCode, sendPhoneCode } from "@/lib/phone-code";
import { clientIp } from "@/lib/rate-limit";
import { createSession } from "@/lib/session";
import { verifyNowReady } from "@/lib/verifynow";
import type { CodeFormState } from "@/lib/code-form";

export type ResetFormState = (CodeFormState & { phone?: string }) | undefined;

const BAD_PHONE = "Please enter a Nigerian mobile number, like 0803 123 4567.";

/**
 * Step 1: the number and the new PIN, then a 6-number code by SMS. The new PIN is chosen first
 * because the code only works for 60 seconds.
 * For a number without an account nothing is sent, but everything else is the same: the limits,
 * the waits, the answers and the time it takes. So Forgot PIN never tells whether a number has an account.
 */
async function requestPinResetImpl(_prev: ResetFormState, formData: FormData): Promise<ResetFormState> {
  const rawPhone = String(formData.get("phone") ?? "");
  // Without VerifyNow no code can reach the farmer: say so instead of pretending.
  if (!verifyNowReady()) return { error: NOT_AVAILABLE, phone: rawPhone };
  const phone = normalizeNigerianPhone(rawPhone);
  if (!phone) return { error: BAD_PHONE, phone: rawPhone };
  const pin = String(formData.get("pin") ?? "");
  if (!isValidPin(pin)) return { error: "Your new PIN must be exactly 4 numbers.", phone: rawPhone };
  if (pin !== String(formData.get("pinAgain") ?? "")) {
    return { error: "The two PINs are not the same. Please type them again.", phone: rawPhone };
  }

  const found = await prisma.user.findUnique({ where: { phone }, select: { id: true, blockedAt: true } });
  // A blocked account is treated like a number without one: no code is sent.
  const user = found && !found.blockedAt ? found : null;
  // Hashed either way, so both take the same time.
  const pinHash = await hashPin(pin);
  const sent = await sendPhoneCode({ phone, purpose: "PIN_RESET", pinHash, userId: user?.id ?? null, ghost: !user, ip: await clientIp() });
  return codeReply(sent, rawPhone);
}

/** Step 2: the code box. "verify" checks the code and sets the new PIN; "resend" sends a new code. */
async function resetPinImpl(_prev: ResetFormState, formData: FormData): Promise<ResetFormState> {
  if (!verifyNowReady()) return { error: NOT_AVAILABLE };
  const rawPhone = String(formData.get("phone") ?? "");
  const phone = normalizeNigerianPhone(rawPhone);
  if (!phone) return { error: BAD_PHONE, phone: rawPhone };
  const latest = await latestCode(phone, "PIN_RESET");

  if (formData.get("intent") === "resend") {
    // The same answers whether or not the number has an account (latest.userId is null then).
    if (!latest || latest.createdAt.getTime() < Date.now() - 60 * 60_000) {
      return { error: "Please start again: type your number and new PIN.", phone: rawPhone };
    }
    const sent = await sendPhoneCode({
      phone,
      purpose: "PIN_RESET",
      pinHash: latest.pinHash,
      userId: latest.userId,
      ghost: !latest.userId,
      ip: await clientIp(),
    });
    return codeReply(sent, rawPhone, { latest });
  }

  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) {
    return { step: "code", phone: rawPhone, ...codeStatus(latest), error: "The code is 6 numbers. Please check the SMS." };
  }
  const checked = await checkPhoneCode(phone, "PIN_RESET", code);
  if (!checked.ok) {
    const { seconds, error, whatsapp, expired } = checked;
    return { step: "code", phone: rawPhone, seconds, error, whatsapp, expired };
  }
  const row = checked.row;
  const userId = row.userId;
  if (!userId) return { step: "code", phone: rawPhone, seconds: 0, expired: true, error: "Please start again." };
  // Blocked after the code was sent.
  if ((await prisma.user.findUnique({ where: { id: userId }, select: { blockedAt: true } }))?.blockedAt) {
    return { error: BLOCKED_MESSAGE, whatsapp: supportWhatsAppLink(BLOCKED_WHATSAPP_TEXT) ?? undefined, phone: rawPhone };
  }

  const used = await prisma.$transaction(async (tx) => {
    // Mark the code used only if nobody used it a moment ago.
    if (!(await claimCode(tx, row))) return false;
    await tx.user.update({
      where: { id: userId },
      data: { pinHash: row.pinHash, failedPinAttempts: 0, lockedUntil: null },
    });
    // Log out every phone that was logged in with the old PIN.
    await tx.session.deleteMany({ where: { userId } });
    return true;
  });
  if (!used) return { step: "code", phone: rawPhone, seconds: 0, expired: true, error: "This code was already used. Ask for a new one." };

  await createSession(userId);
  redirect("/today");
}

export async function requestPinReset(_prev: ResetFormState, formData: FormData): Promise<ResetFormState> {
  return measure("action requestPinReset", () => requestPinResetImpl(_prev, formData));
}

export async function resetPin(_prev: ResetFormState, formData: FormData): Promise<ResetFormState> {
  return measure("action resetPin", () => resetPinImpl(_prev, formData));
}
