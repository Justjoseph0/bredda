// PIN hashing without server-only, so scripts (like the seed) hash PINs exactly as the app does.
// App code should import from "@/lib/pin" instead.
import { createHmac, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";

/**
 * A 4-digit PIN has only 10,000 possible values, so a bcrypt hash alone could be
 * cracked in seconds if the database ever leaked. We first mix the PIN with a
 * secret "pepper" that lives only in the server environment, never in the database.
 */
function pepper(pin: string): string {
  const secret = process.env.PIN_PEPPER;
  if (!secret || secret.length < 16) {
    throw new Error("PIN_PEPPER is missing or too short. See .env.example.");
  }
  return createHmac("sha256", secret).update(pin).digest("base64");
}

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export async function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pepper(pin), 10);
}

export async function verifyPin(pin: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pepper(pin), hash);
}

/** PIN reset codes are stored as an HMAC keyed with the same server secret. */
export function hashResetCode(code: string): string {
  const secret = process.env.PIN_PEPPER;
  if (!secret || secret.length < 16) {
    throw new Error("PIN_PEPPER is missing or too short. See .env.example.");
  }
  return createHmac("sha256", secret).update(`reset:${code}`).digest("hex");
}

export function resetCodeMatches(code: string, storedHash: string): boolean {
  const a = Buffer.from(hashResetCode(code), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
