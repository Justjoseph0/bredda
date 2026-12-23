"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { CodeFormState } from "@/lib/code-form";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { normalizeNigerianPhone } from "@/lib/phone";
import { checkPhoneCode, claimCode, codeReply, codeStatus, latestCode, sendPhoneCode } from "@/lib/phone-code";
import { hashPin, isValidPin } from "@/lib/pin";
import { clientIp } from "@/lib/rate-limit";
import { requireUser } from "@/lib/session";
import { verifyNowReady } from "@/lib/verifynow";

// Settings → Add a phone number, for farmers who log in with Google: the number, a new PIN, then
// the SMS code (same codes, waits and daily limits as sign-up and Forgot PIN). Never takes a number
// that already has an account.

export type AddPhoneState = (CodeFormState & { phone?: string }) | undefined;

const BAD_PHONE = "Please enter a Nigerian mobile number, like 0803 123 4567.";
const TAKEN = "This phone number already has a Bredda account.";
const NOT_AVAILABLE = "Adding a phone number is not available right now.";

async function startImpl(_prev: AddPhoneState, formData: FormData): Promise<AddPhoneState> {
  const user = await requireUser();
  if (!verifyNowReady()) return { error: NOT_AVAILABLE };
  if (user.phone) return { error: "This account already has a phone number." };
  const rawPhone = String(formData.get("phone") ?? "");
  const pin = String(formData.get("pin") ?? "");
  const phone = normalizeNigerianPhone(rawPhone);
  if (!phone) return { error: BAD_PHONE, phone: rawPhone };
  if (!isValidPin(pin)) return { error: "Your PIN must be exactly 4 numbers.", phone: rawPhone };
  if (pin !== String(formData.get("pinAgain") ?? "")) {
    return { error: "The two PINs are not the same. Please type them again.", phone: rawPhone };
  }
  if (await prisma.user.findUnique({ where: { phone }, select: { id: true } })) return { error: TAKEN, phone: rawPhone };
  const sent = await sendPhoneCode({ phone, purpose: "ADD_PHONE", pinHash: await hashPin(pin), userId: user.id, ip: await clientIp() });
  return codeReply(sent, rawPhone);
}

async function codeImpl(_prev: AddPhoneState, formData: FormData): Promise<AddPhoneState> {
  const user = await requireUser();
  if (!verifyNowReady()) return { error: NOT_AVAILABLE };
  const rawPhone = String(formData.get("phone") ?? "");
  const phone = normalizeNigerianPhone(rawPhone);
  if (!phone) return { error: BAD_PHONE, phone: rawPhone };
  // Only a code this account asked for, from this phone.
  const found = await latestCode(phone, "ADD_PHONE");
  const latest = found?.userId === user.id ? found : null;

  if (formData.get("intent") === "resend") {
    if (!latest || latest.createdAt.getTime() < Date.now() - 60 * 60_000) {
      return { error: "Please start again: type your number and PIN.", phone: rawPhone };
    }
    if (await prisma.user.findUnique({ where: { phone }, select: { id: true } })) return { error: TAKEN, phone: rawPhone };
    const sent = await sendPhoneCode({ phone, purpose: "ADD_PHONE", pinHash: latest.pinHash, userId: user.id, ip: await clientIp() });
    return codeReply(sent, rawPhone, { latest });
  }

  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) {
    return { step: "code", phone: rawPhone, ...codeStatus(latest), error: "The code is 6 numbers. Please check the SMS." };
  }
  const checked = await checkPhoneCode(phone, "ADD_PHONE", code);
  if (!checked.ok) {
    const { seconds, error, whatsapp, expired } = checked;
    return { step: "code", phone: rawPhone, seconds, error, whatsapp, expired };
  }
  const row = checked.row;
  if (row.userId !== user.id) return { step: "code", phone: rawPhone, seconds: 0, expired: true, error: "Please start again: type your number and PIN." };
  try {
    const added = await prisma.$transaction(async (tx) => {
      if (!(await claimCode(tx, row))) return false;
      const { count } = await tx.user.updateMany({ where: { id: user.id, phone: null }, data: { phone, pinHash: row.pinHash } });
      return count === 1;
    });
    if (!added) return { step: "code", phone: rawPhone, seconds: 0, expired: true, error: "This code was already used. Ask for a new one." };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { error: TAKEN, phone: rawPhone };
    throw e;
  }
  revalidatePath("/settings");
  redirect("/settings?phone=added");
}

export async function addPhone(prev: AddPhoneState, formData: FormData): Promise<AddPhoneState> {
  return measure("action addPhone", () => startImpl(prev, formData));
}

export async function addPhoneCode(prev: AddPhoneState, formData: FormData): Promise<AddPhoneState> {
  return measure("action addPhoneCode", () => codeImpl(prev, formData));
}
