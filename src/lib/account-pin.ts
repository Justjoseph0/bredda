import "server-only";
import { prisma } from "@/lib/db";
import { isValidPin, verifyPin } from "@/lib/pin";

// The PIN asked again in Settings before a change to how the farmer logs in (adding or removing
// Google). Wrong PINs count with the ones on the login page: 5 in a row lock the account for 15
// minutes, so someone holding an unlocked phone cannot guess it here either.

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

export type PinCheck = { ok: true } | { ok: false; error: string };

export async function checkAccountPin(userId: string, pin: string): Promise<PinCheck> {
  if (!isValidPin(pin)) return { ok: false, error: "Your PIN is exactly 4 numbers." };
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { pinHash: true, failedPinAttempts: true, lockedUntil: true },
  });
  if (!user?.pinHash) return { ok: false, error: "This account has no PIN." };
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    return { ok: false, error: `Too many wrong PINs. Please wait ${minutes} ${minutes === 1 ? "minute" : "minutes"} and try again.` };
  }
  if (!(await verifyPin(pin, user.pinHash))) {
    const { failedPinAttempts } = await prisma.user.update({
      where: { id: userId },
      data: { failedPinAttempts: { increment: 1 } },
      select: { failedPinAttempts: true },
    });
    if (failedPinAttempts >= MAX_ATTEMPTS) {
      await prisma.user.update({
        where: { id: userId },
        data: { failedPinAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000) },
      });
      return { ok: false, error: `Too many wrong PINs. Please wait ${LOCK_MINUTES} minutes and try again.` };
    }
    return { ok: false, error: "That PIN is not correct." };
  }
  if (user.failedPinAttempts > 0 || user.lockedUntil) {
    await prisma.user.update({ where: { id: userId }, data: { failedPinAttempts: 0, lockedUntil: null } });
  }
  return { ok: true };
}
