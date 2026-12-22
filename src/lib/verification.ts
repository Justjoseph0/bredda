import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { normalizeNigerianPhone } from "./phone";
import { hit } from "./rate-limit";

// How sign-up checks a new farmer's phone, and the limits on SMS codes
// (sign-up and Forgot PIN share them).

export const CODE_MINUTES = 10;
export const MAX_CODE_ATTEMPTS = 5;
export const RESEND_SECONDS = 60;

export const LIMITS = {
  // Codes sent to one number, sign-up and Forgot PIN together.
  codesPerPhoneHour: 3,
  codesPerPhoneDay: 5,
  // Farmers on the same mobile network often share one IP address, so this is loose.
  codesPerIpHour: 20,
  // Sign-up tries (every press of "Create account").
  signupsPerPhoneHour: 5,
  signupsPerIpHour: 30,
  // Wrong PINs, and numbers without an account. Successful logins are not counted.
  loginFailsPerPhoneHour: 10,
  loginFailsPerIpHour: 100,
} as const;

/** Code SMS the whole app may send in one day (Nigerian time), sign-up and Forgot PIN together. */
export function codeSmsDailyLimit(): number {
  const n = Number(process.env.CODE_SMS_DAILY_LIMIT);
  return Number.isInteger(n) && n >= 0 && process.env.CODE_SMS_DAILY_LIMIT?.trim() ? n : 100;
}

/** Termii is ready only when all three settings are there. */
export function termiiReady(): boolean {
  return Boolean(
    process.env.TERMII_API_KEY?.trim() && process.env.TERMII_BASE_URL?.trim() && process.env.TERMII_SENDER_ID?.trim(),
  );
}

function inviteCode(): string | null {
  return process.env.INVITE_CODE?.trim() || null;
}

/**
 * sms: a code by SMS proves the number. invite: an invite code instead, until Termii is set.
 * closed: neither is set in production. open: neither is set while developing.
 */
export type SignupMode = "sms" | "invite" | "closed" | "open";

export function signupMode(): SignupMode {
  if (termiiReady()) return "sms";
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

export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** Thrown inside a transaction to refuse a request; the transaction is rolled back. */
export class Refused extends Error {}

/**
 * Checks every code limit for this number and IP and counts one more code.
 * Call inside a transaction: throws Refused (rolling the counts back) if a limit is reached.
 */
export async function reserveCodeSms(tx: Prisma.TransactionClient, phone: string, ip: string): Promise<void> {
  // One request at a time per number, so two quick taps cannot both pass the checks.
  await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${`code:${phone}`}))) AS locked`;

  const [last] = await tx.$queryRaw<{ at: Date | null }[]>`
    SELECT max(at) AS at FROM (
      SELECT max("createdAt") AS at FROM "SignupCode" WHERE "phone" = ${phone}
      UNION ALL
      SELECT max(c."createdAt") FROM "PinResetCode" c JOIN "User" u ON u."id" = c."userId" WHERE u."phone" = ${phone}
    ) AS codes`;
  if (last?.at) {
    const wait = Math.ceil((new Date(last.at).getTime() + RESEND_SECONDS * 1000 - Date.now()) / 1000);
    if (wait > 0) throw new Refused(`Please wait ${wait} seconds before asking for a new code.`);
  }

  if ((await hit(tx, `code:phone:${phone}`, "hour")) > LIMITS.codesPerPhoneHour) {
    throw new Refused("Too many codes for this number. Please wait an hour and try again.");
  }
  if ((await hit(tx, `code-day:phone:${phone}`, "day")) > LIMITS.codesPerPhoneDay) {
    throw new Refused("Too many codes for this number today. Please try again tomorrow.");
  }
  if ((await hit(tx, `code:ip:${ip}`, "hour")) > LIMITS.codesPerIpHour) {
    throw new Refused("Too many codes asked from this network. Please wait an hour and try again.");
  }
  if ((await hit(tx, "code-day:all", "day")) > codeSmsDailyLimit()) {
    throw new Refused("Bredda cannot send more codes today. Please try again tomorrow.");
  }
}

export const NOT_AVAILABLE = "Resetting your PIN by SMS is not available yet. Message us on WhatsApp.";
export const SIGNUP_CLOSED = "Sign-up is closed for now. Please try again later.";
