import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { CodePurpose, PhoneVerification, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { recordSms } from "@/lib/sms";
import { CODE_SECONDS, MAX_CODE_ATTEMPTS, Refused, reserveCodeSms, supportWhatsAppLink } from "@/lib/verification";
import { checkCode, sendCode } from "@/lib/verifynow";

// Sign-up and Forgot PIN codes, sent and checked by VerifyNow. A code works only for the number,
// the purpose (sign-up or Forgot PIN) and the phone that asked for it: that phone gets a random
// value in an httpOnly cookie, and the code's row keeps only its SHA-256.

const REQUESTER_COOKIE = "bredda-code";

export const WRONG_CODE = "That code is not correct. Check the SMS and try again.";
export const EXPIRED_CODE = "This code has expired. Ask for a new one.";
export const TOO_MANY_CODES = "Too many wrong codes. Ask for a new one.";
const DOWN = "We cannot send or check SMS codes right now. Please try again later, or message us on WhatsApp.";
const DOWN_NO_WHATSAPP = "We cannot send or check SMS codes right now. Please try again later.";

/** A refusal the farmer can read, with the WhatsApp button when the problem is on our side. */
export type CodeProblem = { error: string; whatsapp?: string; expired?: boolean };

function down(): CodeProblem {
  const whatsapp = supportWhatsAppLink("Hello, I cannot get my Bredda SMS code.");
  return whatsapp ? { error: DOWN, whatsapp } : { error: DOWN_NO_WHATSAPP };
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** This phone's requester value, made and stored in a cookie the first time. */
async function requesterHash(create: boolean): Promise<string | null> {
  const store = await cookies();
  let value = store.get(REQUESTER_COOKIE)?.value;
  if (!value && create) {
    value = randomBytes(32).toString("base64url");
    store.set(REQUESTER_COOKIE, value, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24,
    });
  }
  return value ? sha256(value) : null;
}

/** Seconds the code still works, for the countdown. */
export function secondsLeft(row: Pick<PhoneVerification, "expiresAt">): number {
  return Math.max(0, Math.ceil((row.expiresAt.getTime() - Date.now()) / 1000));
}

/** Whether a code can still be typed, and for how long: for replies that do not check it. */
export function codeStatus(row: PhoneVerification | null): { seconds: number; expired: boolean } {
  const seconds = row ? secondsLeft(row) : 0;
  return { seconds, expired: !row || Boolean(row.usedAt) || row.attempts >= MAX_CODE_ATTEMPTS || seconds === 0 };
}

/** The latest code this phone asked for, for this number and purpose (null if another phone asked). */
export async function latestCode(phone: string, purpose: CodePurpose): Promise<PhoneVerification | null> {
  const mine = await requesterHash(false);
  if (!mine) return null;
  const row = await prisma.phoneVerification.findFirst({ where: { phone, purpose }, orderBy: { createdAt: "desc" } });
  return row && row.requesterHash === mine ? row : null;
}

class SendFailed extends Error {
  constructor(readonly problem: CodeProblem) {
    super("send failed");
  }
}

/**
 * Checks the limits, asks VerifyNow to send a code by SMS and saves its id. A failed send is not
 * counted against the farmer's limits.
 */
export async function sendPhoneCode(input: {
  phone: string;
  purpose: CodePurpose;
  pinHash: string;
  userId?: string;
  ip: string;
}): Promise<{ ok: true; seconds: number } | ({ ok: false } & CodeProblem)> {
  const requester = (await requesterHash(true))!;
  let detail = "";
  let verificationId: string | null = null;
  try {
    await prisma.$transaction(
      async (tx) => {
        await reserveCodeSms(tx, input.phone, input.ip);
        const sent = await sendCode(input.phone);
        detail = sent.detail;
        if (!sent.ok) {
          throw new SendFailed(
            sent.kind === "busy" ? { error: "Please wait a minute before asking for a new code." } : down(),
          );
        }
        verificationId = sent.verificationId;
        // Only the newest code works.
        await tx.phoneVerification.updateMany({
          where: { phone: input.phone, purpose: input.purpose, usedAt: null },
          data: { usedAt: new Date() },
        });
        await tx.phoneVerification.create({
          data: {
            phone: input.phone,
            purpose: input.purpose,
            verificationId: sent.verificationId,
            requesterHash: requester,
            pinHash: input.pinHash,
            userId: input.userId ?? null,
            expiresAt: new Date(Date.now() + CODE_SECONDS * 1000),
          },
        });
      },
      // The SMS is sent inside the transaction, so a failed send rolls the limit counts back.
      { timeout: 45_000, maxWait: 10_000 },
    );
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    if (!(e instanceof SendFailed)) throw e;
    console.warn(`VerifyNow send failed: ${detail}`);
    await record(input, null, detail);
    return { ok: false, ...e.problem };
  }
  await record(input, verificationId, detail);
  return { ok: true, seconds: CODE_SECONDS };
}

/** One row in the SMS log per code, so the codes VerifyNow charges for can be counted. */
async function record(input: { phone: string; purpose: CodePurpose; userId?: string }, id: string | null, detail: string) {
  await recordSms(prisma, {
    userId: input.userId ?? null,
    phone: input.phone,
    purpose: input.purpose,
    message: "Code sent by VerifyNow (Bredda never sees it)",
    result: {
      status: id ? "SENT" : "FAILED",
      provider: "verifynow",
      providerMessageId: id,
      response: { verifynow: detail },
      error: id ? null : detail,
    },
  });
}

/**
 * Checks the code the farmer typed with VerifyNow. On "right" the caller marks the row used (only
 * if nobody used it a moment ago) and does the work in one transaction.
 */
export async function checkPhoneCode(
  phone: string,
  purpose: CodePurpose,
  code: string,
): Promise<{ ok: true; row: PhoneVerification } | ({ ok: false; seconds: number } & CodeProblem)> {
  const row = await latestCode(phone, purpose);
  if (!row) return { ok: false, seconds: 0, error: WRONG_CODE };
  if (row.usedAt || row.expiresAt <= new Date()) return { ok: false, seconds: 0, error: EXPIRED_CODE, expired: true };

  // Count the try first, so several at once cannot get past 5.
  const counted = await prisma.phoneVerification.updateMany({
    where: { id: row.id, usedAt: null, attempts: { lt: MAX_CODE_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (counted.count === 0) return { ok: false, seconds: 0, error: TOO_MANY_CODES, expired: true };

  const { result, detail } = await checkCode(row.verificationId, code);
  const seconds = secondsLeft(row);
  switch (result) {
    case "right":
      return { ok: true, row };
    case "wrong":
      return row.attempts + 1 >= MAX_CODE_ATTEMPTS
        ? { ok: false, seconds: 0, error: TOO_MANY_CODES, expired: true }
        : { ok: false, seconds, error: WRONG_CODE };
    case "expired":
    case "used":
    case "too-many":
      await prisma.phoneVerification.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
      return { ok: false, seconds: 0, error: result === "too-many" ? TOO_MANY_CODES : EXPIRED_CODE, expired: true };
    case "down":
      console.warn(`VerifyNow check failed: ${detail}`);
      // Not the farmer's fault: give the try back.
      await prisma.phoneVerification.update({ where: { id: row.id }, data: { attempts: { decrement: 1 } } });
      return { ok: false, seconds, ...down() };
  }
}

/** Marks the code used, in the caller's transaction. False if it was used a moment ago. */
export async function claimCode(tx: Prisma.TransactionClient, row: PhoneVerification): Promise<boolean> {
  const { count } = await tx.phoneVerification.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  return count === 1;
}
