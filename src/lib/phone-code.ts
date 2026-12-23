import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { CodePurpose, PhoneVerification, Prisma } from "@/generated/prisma/client";
import type { CodeFormState } from "@/lib/code-form";
import { prisma } from "@/lib/db";
import { recordSms } from "@/lib/sms";
import { giveBack, windowStart } from "@/lib/rate-limit";
import {
  CODE_SECONDS,
  LIMITS,
  MAX_CODE_ATTEMPTS,
  Refused,
  countedKeys,
  noMoreCodesMessage,
  reserveCode,
  resendWait,
  supportWhatsAppLink,
} from "@/lib/verification";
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
export async function requesterHash(create: boolean): Promise<string | null> {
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

/** What the code screen needs after a code is asked for. */
export type SendOutcome =
  | {
      ok: true;
      seconds: number;
      /** Seconds until another code may be asked; null when this was the last one today. */
      resendIn: number | null;
    }
  | ({
      ok: false;
      /** Seconds to wait before asking again, for the countdown on the button. */
      wait?: number;
      /** This phone already has a code for this number: show it again instead of refusing. */
      resume?: PhoneVerification;
      /** No more codes for this number today. */
      noMore?: boolean;
    } & CodeProblem);

/** How long VerifyNow took to answer lately, so a code that is not sent takes as long. */
let typicalSendMs = 800;

/**
 * Checks the limits and saves the code's row and counts first, then asks VerifyNow to send a code by
 * SMS. Many fast taps wait for each other while the row is saved, so only one SMS goes out.
 * ghost: Forgot PIN for a number without an account. Everything happens the same way (limits,
 * waits, answers, time taken) except that no SMS is sent, so the answer never tells whether the
 * number has an account.
 */
export async function sendPhoneCode(input: {
  phone: string;
  purpose: CodePurpose;
  pinHash: string;
  userId?: string | null;
  ip: string;
  ghost?: boolean;
}): Promise<SendOutcome> {
  const requester = (await requesterHash(true))!;
  const ghost = Boolean(input.ghost);
  let reserved;
  try {
    reserved = await prisma.$transaction(
      (tx) => reserveCode(tx, { ...input, requester, userId: input.userId ?? null, ghost }),
      { timeout: 15_000, maxWait: 15_000 },
    );
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    // Only which limit stopped someone, never the number or IP: to see if real farmers are blocked.
    if (e.kind === "network" || e.kind === "app") console.warn(`[code-limit] ${e.kind}`);
    if (e.kind === "day") return { ok: false, noMore: true, ...noMoreCodesMessage() };
    if (e.kind === "wait" && e.resumeId) {
      // The same phone asked again (refreshed, or went back): its code is still the one to type.
      const row = await prisma.phoneVerification.update({
        where: { id: e.resumeId },
        data: { pinHash: input.pinHash },
      });
      return { ok: false, error: e.message, wait: e.wait, resume: row };
    }
    return { ok: false, error: e.message, wait: e.wait };
  }
  const resendIn = reserved.codesToday >= LIMITS.codesPerPhoneDay ? null : resendWait(reserved.codesToday);

  if (ghost) {
    await new Promise((r) => setTimeout(r, typicalSendMs * (0.8 + Math.random() * 0.4)));
    await retireOlderCodes(input.phone, input.purpose, reserved.id);
    return { ok: true, seconds: CODE_SECONDS, resendIn };
  }

  const started = Date.now();
  const sent = await sendCode(input.phone);
  if (sent.ok || sent.answered) typicalSendMs = Math.min(5_000, Math.round(typicalSendMs * 0.8 + (Date.now() - started) * 0.2));

  if (!sent.ok) {
    console.warn(`VerifyNow send failed: ${sent.detail}`);
    await record(input, null, sent.detail);
    if (sent.answered) {
      // VerifyNow refused, so no SMS went out: the farmer gets the code and the counts back.
      await prisma.phoneVerification.delete({ where: { id: reserved.id } });
      for (const key of countedKeys(requester, input.ip)) await giveBack(prisma, key, "day");
    } else {
      // No answer (timeout): the SMS may have gone out, so it stays counted, but no code can match.
      await prisma.phoneVerification.update({ where: { id: reserved.id }, data: { usedAt: new Date() } });
    }
    return { ok: false, ...(sent.kind === "busy" ? { error: "Please wait a minute before asking for a new code." } : down()) };
  }

  await prisma.phoneVerification.update({ where: { id: reserved.id }, data: { verificationId: sent.verificationId } });
  await retireOlderCodes(input.phone, input.purpose, reserved.id);
  await record(input, sent.verificationId, sent.detail);
  return { ok: true, seconds: CODE_SECONDS, resendIn };
}

/**
 * The screen's next state after asking for a code. `onCodeScreen`: the farmer pressed "Send a new
 * code" on the code screen (`latest` is the code shown there), not the first form.
 */
export function codeReply(
  sent: SendOutcome,
  phone: string,
  onCodeScreen?: { latest: PhoneVerification | null },
): CodeFormState & { phone: string } {
  const now = Date.now();
  if (sent.ok) {
    return {
      step: "code",
      phone,
      seconds: sent.seconds,
      sentAt: now,
      resendIn: sent.resendIn,
      stamp: now,
      notice: onCodeScreen ? "A new code is on its way." : undefined,
      // The last code today: if it does not come, WhatsApp is the way to get help.
      whatsapp: sent.resendIn === null ? noMoreCodesMessage().whatsapp : undefined,
    };
  }
  // Asked again from the first form (after a refresh or going back): show the code already sent.
  // On the code screen itself, the farmer wants a new code, so they are told how long to wait.
  if (sent.resume && !onCodeScreen) {
    // This phone asked again while its code still counts: show that code, and when the next one can come.
    return {
      step: "code",
      phone,
      ...codeStatus(sent.resume),
      sentAt: sent.resume.createdAt.getTime(),
      resendIn: sent.wait ?? 0,
      stamp: now,
      notice: "We already sent you a code. Type it below.",
    };
  }
  const refused = { phone, error: sent.error, whatsapp: sent.whatsapp, resendIn: sent.noMore ? null : sent.wait, stamp: now };
  // On the code screen, the code shown there keeps working if it still can.
  return onCodeScreen ? { ...refused, step: "code", ...codeStatus(onCodeScreen.latest) } : refused;
}

/** Only the newest code for a number and purpose works. */
async function retireOlderCodes(phone: string, purpose: CodePurpose, keepId: string) {
  await prisma.phoneVerification.updateMany({
    where: { phone, purpose, usedAt: null, id: { not: keepId } },
    data: { usedAt: new Date() },
  });
}

/** Seconds until another code may be asked for this number, or null when none is left today. */
export async function resendStatus(phone: string): Promise<number | null> {
  const rows = await prisma.phoneVerification.findMany({
    where: { phone, createdAt: { gte: windowStart("day") } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (rows.length >= LIMITS.codesPerPhoneDay) return null;
  if (!rows.length) return 0;
  return Math.max(0, Math.ceil((rows[0].createdAt.getTime() + resendWait(rows.length) * 1000 - Date.now()) / 1000));
}

/** One row in the SMS log per code, so the codes VerifyNow charges for can be counted. */
async function record(input: { phone: string; purpose: CodePurpose; userId?: string | null }, id: string | null, detail: string) {
  await recordSms(prisma, {
    userId: input.userId ?? null,
    phone: input.phone,
    purpose: input.purpose,
    message: "Code sent by VerifyNow (the code is not saved)",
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

  // A code that was never sent (no account, or VerifyNow did not answer) cannot match: the same
  // answer as a wrong code, without asking VerifyNow.
  const { result, detail } = /^(none|pending):/.test(row.verificationId)
    ? { result: "wrong" as const, detail: "not sent" }
    : await checkCode(row.verificationId, code);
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
