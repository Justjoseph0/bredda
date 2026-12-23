import "server-only";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { CodePurpose, Prisma } from "@/generated/prisma/client";
import { NO_CODE_YET, minSec } from "./code-form";
import { normalizeNigerianPhone } from "./phone";
import { hit, windowStart } from "./rate-limit";
import { verifyNowReady } from "./verifynow";

// How sign-up checks a new farmer's phone, and the limits on SMS codes
// (sign-up and Forgot PIN share them). VerifyNow sends and checks the codes; Termii is only for
// the daily reminder SMS.

/** VerifyNow's codes stop working after 60 seconds, so Bredda's do too. */
export const CODE_SECONDS = 60;
export const MAX_CODE_ATTEMPTS = 5;

/**
 * Waits before the next code to the same number: 1 minute after the 1st code, 3 after the 2nd,
 * 10 after the 3rd. Counted from the saved codes, so another phone or browser cannot skip them.
 */
export const RESEND_WAITS = [60, 180, 600] as const;

export const LIMITS = {
  // Codes sent to one number in a day (Nigerian time), sign-up and Forgot PIN together.
  codesPerPhoneDay: 3,
  // Codes asked from one phone or browser (its cookie) in a day, whatever the numbers.
  codesPerDeviceDay: 4,
  // Sign-up tries (every press of "Create account").
  signupsPerPhoneHour: 5,
  signupsPerIpHour: 30,
  // Wrong PINs, and numbers without an account. Successful logins are not counted.
  loginFailsPerPhoneHour: 10,
  loginFailsPerIpHour: 100,
} as const;

/** Seconds to wait after the latest code, when `codesToday` codes went to the number today. */
export function resendWait(codesToday: number): number {
  return RESEND_WAITS[Math.min(Math.max(codesToday, 1), RESEND_WAITS.length) - 1];
}

/** Code SMS the whole app may send in one day (Nigerian time), sign-up and Forgot PIN together. */
export function codeSmsDailyLimit(): number {
  const n = Number(process.env.CODE_SMS_DAILY_LIMIT);
  return Number.isInteger(n) && n >= 0 && process.env.CODE_SMS_DAILY_LIMIT?.trim() ? n : 30;
}

/**
 * Codes asked from one network (IP) in a day (Nigerian time). Many farmers on MTN or Airtel share
 * one IP, so this is looser than per phone; it still stops one person using up the app's daily
 * codes. CODE_SMS_IP_DAILY_LIMIT, default 10.
 */
export function codeIpDailyLimit(): number {
  const n = Number(process.env.CODE_SMS_IP_DAILY_LIMIT);
  return Number.isInteger(n) && n >= 0 && process.env.CODE_SMS_IP_DAILY_LIMIT?.trim() ? n : 10;
}

/** Termii (the daily reminder SMS only) is ready only when all three settings are there. */
export function termiiReady(): boolean {
  return Boolean(
    process.env.TERMII_API_KEY?.trim() && process.env.TERMII_BASE_URL?.trim() && process.env.TERMII_SENDER_ID?.trim(),
  );
}

function inviteCode(): string | null {
  return process.env.INVITE_CODE?.trim() || null;
}

/**
 * sms: a code by SMS (VerifyNow) proves the number. invite: an invite code instead, until VerifyNow is set.
 * closed: neither is set in production. open: neither is set while developing.
 */
export type SignupMode = "sms" | "invite" | "closed" | "open";

export function signupMode(): SignupMode {
  if (verifyNowReady()) return "sms";
  if (inviteCode()) return "invite";
  return process.env.NODE_ENV === "production" ? "closed" : "open";
}

/** Case and spaces do not matter. Compared in constant time. */
export function inviteCodeMatches(given: string): boolean {
  const expected = inviteCode();
  if (!expected) return false;
  const digest = (s: string) => createHash("sha256").update(s.replace(/\s+/g, "").toUpperCase()).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** https://wa.me/234... from SUPPORT_WHATSAPP, or null when it is not set. */
export function supportWhatsAppLink(message = "Hello, I need help with my Bredda PIN."): string | null {
  const raw = process.env.SUPPORT_WHATSAPP?.trim();
  if (!raw) return null;
  const digits = (normalizeNigerianPhone(raw) ?? raw).replace(/\D/g, "");
  if (digits.length < 8) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/** Why a code was refused: the action shows the message, a countdown or the WhatsApp button. */
export type RefusalKind = "wait" | "day" | "device" | "network" | "app";

/** Thrown inside a transaction to refuse a request; the transaction is rolled back. */
export class Refused extends Error {
  constructor(
    message: string,
    readonly kind: RefusalKind,
    /** Seconds until the next code may be asked (kind "wait"). */
    readonly wait?: number,
    /** The latest code for this number, when this phone asked for it with this purpose. */
    readonly resumeId?: string,
  ) {
    super(message);
  }
}

const NO_MORE_TODAY = "You can get 3 codes a day. Please try again tomorrow.";
/** The farmer's daily codes are used up: WhatsApp if there is a number to message. */
export function noMoreCodesMessage(): { error: string; whatsapp?: string } {
  const whatsapp = supportWhatsAppLink("Hello, I did not get my Bredda SMS code.");
  return whatsapp ? { error: NO_CODE_YET, whatsapp } : { error: NO_MORE_TODAY };
}

export type Reservation = { id: string; codesToday: number };

/**
 * Checks every code limit and saves the code's row and the counts, before VerifyNow is called.
 * Call inside a short transaction: throws Refused (rolling the counts back) if a limit is reached.
 * Many fast taps wait for each other here, so only the first is let through.
 */
export async function reserveCode(
  tx: Prisma.TransactionClient,
  input: { phone: string; purpose: CodePurpose; requester: string; ip: string; pinHash: string; userId: string | null; ghost: boolean },
): Promise<Reservation> {
  const { phone } = input;
  // One request at a time per number, so two quick taps cannot both pass the checks.
  await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${`code:${phone}`}))) AS locked`;

  const dayStart = windowStart("day");
  const recent = await tx.phoneVerification.findMany({
    where: { phone, createdAt: { gte: new Date(Math.min(dayStart.getTime(), Date.now() - RESEND_WAITS.at(-1)! * 1000)) } },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true, requesterHash: true, purpose: true },
  });
  const codesToday = recent.filter((r) => r.createdAt >= dayStart).length;
  const last = recent[0];

  if (codesToday >= LIMITS.codesPerPhoneDay) {
    throw new Refused(noMoreCodesMessage().error, "day");
  }
  if (last) {
    const wait = Math.ceil((last.createdAt.getTime() + resendWait(codesToday) * 1000 - Date.now()) / 1000);
    if (wait > 0) {
      const mine = last.requesterHash === input.requester && last.purpose === input.purpose;
      throw new Refused(`Please wait ${minSec(wait)} before asking for a new code.`, "wait", wait, mine ? last.id : undefined);
    }
  }

  if ((await hit(tx, `code-day:device:${input.requester}`, "day")) > LIMITS.codesPerDeviceDay) {
    throw new Refused("Too many codes asked from this phone today. Please try again tomorrow.", "device");
  }
  if ((await hit(tx, `code-day:ip:${input.ip}`, "day")) > codeIpDailyLimit()) {
    throw new Refused("Too many codes asked from this network today. Please try again tomorrow.", "network");
  }
  if ((await hit(tx, "code-day:all", "day")) > codeSmsDailyLimit()) {
    throw new Refused("Bredda cannot send more codes today. Please try again tomorrow.", "app");
  }

  // VerifyNow's id comes after the send. Until then (and for ever, for a Forgot PIN number
  // without an account, where nothing is sent) the row has a placeholder no code can match.
  const row = await tx.phoneVerification.create({
    data: {
      phone,
      purpose: input.purpose,
      verificationId: `${input.ghost ? "none" : "pending"}:${randomUUID()}`,
      requesterHash: input.requester,
      pinHash: input.pinHash,
      userId: input.userId,
      expiresAt: new Date(Date.now() + CODE_SECONDS * 1000),
    },
    select: { id: true },
  });
  return { id: row.id, codesToday: codesToday + 1 };
}

/** The limit keys a code was counted under, to give the count back if VerifyNow refused it. */
export function countedKeys(requester: string, ip: string): string[] {
  return [`code-day:device:${requester}`, `code-day:ip:${ip}`, "code-day:all"];
}

export const NOT_AVAILABLE = "Resetting your PIN by SMS is not available yet. Message us on WhatsApp.";
export const SIGNUP_CLOSED = "Sign-up is closed for now. Please try again later.";
