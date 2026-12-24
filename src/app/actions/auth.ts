"use server";

import { measure } from "@/lib/perf";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { normalizeNigerianPhone } from "@/lib/phone";
import { hashPin, isValidPin, verifyAgainstDummy, verifyPin } from "@/lib/pin";
import { checkPhoneCode, claimCode, codeReply, codeStatus, latestCode, sendPhoneCode } from "@/lib/phone-code";
import { clientIp, hit, minutesLeft, peek } from "@/lib/rate-limit";
import { createSession, deleteSession } from "@/lib/session";
import { BLOCKED_MESSAGE, BLOCKED_WHATSAPP_TEXT } from "@/lib/blocked";
import { LIMITS, SIGNUP_CLOSED, inviteCodeMatches, signupMode, supportWhatsAppLink } from "@/lib/verification";
import type { CodeFormState } from "@/lib/code-form";
import type { Prisma } from "@/generated/prisma/client";

export type AuthFormState = (CodeFormState & {
  /** Sent back so the phone box is not emptied after a mistake. */
  phone?: string;
}) | undefined;

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const BAD_PHONE = "Please enter a Nigerian mobile number, like 0803 123 4567.";
const BAD_PIN = "Your PIN must be exactly 4 numbers.";
const HAS_ACCOUNT = "This phone number already has an account. Please log in instead.";

async function signupImpl(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const mode = signupMode();
  if (mode === "closed") return { error: SIGNUP_CLOSED };

  const rawPhone = String(formData.get("phone") ?? "");
  const pin = String(formData.get("pin") ?? "");
  const pinAgain = String(formData.get("pinAgain") ?? "");

  const phone = normalizeNigerianPhone(rawPhone);
  if (!phone) return { error: BAD_PHONE, phone: rawPhone };
  if (!isValidPin(pin)) return { error: BAD_PIN, phone: rawPhone };
  if (pin !== pinAgain) {
    return { error: "The two PINs are not the same. Please type them again.", phone: rawPhone };
  }

  // Every try counts, so invite codes cannot be guessed and numbers cannot be flooded.
  const ip = await clientIp();
  const [byPhone, byIp] = await Promise.all([
    hit(prisma, `signup:phone:${phone}`, "hour"),
    hit(prisma, `signup:ip:${ip}`, "hour"),
  ]);
  if (byPhone > LIMITS.signupsPerPhoneHour || byIp > LIMITS.signupsPerIpHour) {
    return {
      error: `Too many tries. Please wait ${minutesLeft("hour")} minutes and try again.`,
      phone: rawPhone,
    };
  }

  if (mode === "invite" && !inviteCodeMatches(String(formData.get("invite") ?? ""))) {
    return { error: "That invite code is not correct. Please check it and try again.", phone: rawPhone };
  }

  const existing = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
  if (existing) return { error: HAS_ACCOUNT, phone: rawPhone };

  const pinHash = await hashPin(pin);
  if (mode === "sms") return sendSignupCode(phone, rawPhone, pinHash, ip);
  return createAccount(phone, pinHash, rawPhone);
}

/** Creates the account and logs in. */
async function createAccount(
  phone: string,
  pinHash: string,
  rawPhone: string,
  claim?: (tx: Prisma.TransactionClient) => Promise<boolean>,
): Promise<AuthFormState> {
  try {
    const user = await prisma.$transaction(async (tx) => {
      if (claim && !(await claim(tx))) return null;
      return tx.user.create({ data: { phone, pinHash }, select: { id: true } });
    });
    if (!user) return { step: "code", phone: rawPhone, seconds: 0, expired: true, error: "This code was already used. Ask for a new one." };
    await createSession(user.id);
  } catch (e) {
    // Two sign-ups with the same number at the same moment.
    if ((e as { code?: string }).code === "P2002") return { error: HAS_ACCOUNT, phone: rawPhone };
    throw e;
  }
  redirect("/today");
}

/** SMS sign-up, step 1: checks the limits and has VerifyNow send a code. */
async function sendSignupCode(phone: string, rawPhone: string, pinHash: string, ip: string): Promise<AuthFormState> {
  return codeReply(await sendPhoneCode({ phone, purpose: "SIGNUP", pinHash, ip }), rawPhone);
}

/** SMS sign-up, step 2: the code box. "verify" checks the code; "resend" sends a new one. */
async function signupCodeImpl(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (signupMode() !== "sms") return { error: SIGNUP_CLOSED };
  const rawPhone = String(formData.get("phone") ?? "");
  const phone = normalizeNigerianPhone(rawPhone);
  if (!phone) return { error: BAD_PHONE, phone: rawPhone };

  // The PIN chosen in step 1 waits, hashed, with the latest code this phone asked for.
  const latest = await latestCode(phone, "SIGNUP");

  if (formData.get("intent") === "resend") {
    if (!latest || latest.createdAt.getTime() < Date.now() - 60 * 60_000) {
      return { error: "Please start again: type your number and PIN.", phone: rawPhone };
    }
    if (await prisma.user.findUnique({ where: { phone }, select: { id: true } })) {
      return { error: HAS_ACCOUNT, phone: rawPhone };
    }
    const sent = await sendPhoneCode({ phone, purpose: "SIGNUP", pinHash: latest.pinHash, ip: await clientIp() });
    return codeReply(sent, rawPhone, { latest });
  }

  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) {
    return { step: "code", phone: rawPhone, ...codeStatus(latest), error: "The code is 6 numbers. Please check the SMS." };
  }
  const checked = await checkPhoneCode(phone, "SIGNUP", code);
  if (!checked.ok) {
    const { seconds, error, whatsapp, expired } = checked;
    return { step: "code", phone: rawPhone, seconds, error, whatsapp, expired };
  }
  const row = checked.row;
  return createAccount(phone, row.pinHash, rawPhone, (tx) => claimCode(tx, row));
}

function tooManyLogins(rawPhone: string): AuthFormState {
  return {
    error: `Too many wrong tries. Please wait ${minutesLeft("hour")} minutes and try again, or tap “Forgot your PIN?”.`,
    phone: rawPhone,
  };
}

async function loginImpl(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const rawPhone = String(formData.get("phone") ?? "");
  const pin = String(formData.get("pin") ?? "");

  const phone = normalizeNigerianPhone(rawPhone);
  if (!phone) return { error: BAD_PHONE, phone: rawPhone };
  if (!isValidPin(pin)) return { error: BAD_PIN, phone: rawPhone };

  // Only failed tries are counted, so farmers sharing a network do not block each other.
  const ip = await clientIp();
  const [byPhone, byIp] = await Promise.all([
    peek(prisma, `login-fail:phone:${phone}`, "hour"),
    peek(prisma, `login-fail:ip:${ip}`, "hour"),
  ]);
  if (byPhone >= LIMITS.loginFailsPerPhoneHour || byIp >= LIMITS.loginFailsPerIpHour) return tooManyLogins(rawPhone);
  const countFailure = () =>
    Promise.all([hit(prisma, `login-fail:phone:${phone}`, "hour"), hit(prisma, `login-fail:ip:${ip}`, "hour")]);

  const wrong = { error: "Phone number or PIN is not correct.", phone: rawPhone };

  const user = await prisma.user.findUnique({ where: { phone } });
  // A phone number always comes with a PIN (the database checks it); the test keeps TypeScript sure.
  if (!user || !user.pinHash) {
    await verifyAgainstDummy(pin);
    await countFailure();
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
    await countFailure();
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

  // Told only after the right PIN, so a number alone never shows it is blocked.
  if (user.blockedAt) return { error: BLOCKED_MESSAGE, whatsapp: supportWhatsAppLink(BLOCKED_WHATSAPP_TEXT) ?? undefined, phone: rawPhone };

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

export async function signupCode(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  return measure("action signupCode", () => signupCodeImpl(_prev, formData));
}

export async function login(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  return measure("action login", () => loginImpl(_prev, formData));
}

export async function logout(): Promise<void> {
  return measure("action logout", () => logoutImpl());
}
