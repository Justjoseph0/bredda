import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { todayInNigeria } from "@/lib/animals";
import {
  SESSION_COOKIE,
  SESSION_DAYS,
  sessionCookieOptions,
} from "@/lib/session-cookie";

const DAY_MS = 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newExpiry(): Date {
  return new Date(Date.now() + SESSION_DAYS * DAY_MS);
}

/** Call only from a Server Action or Route Handler. */
export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  await prisma.session.create({
    data: { userId, tokenHash: hashToken(token), expiresAt: newExpiry() },
  });
  // Signing up or logging in is opening Bredda that day (admin Overview). proxy.ts saves the
  // visits after this; saving it here means it never depends on another page loading.
  await prisma.farmerDay.createMany({ data: [{ userId, date: new Date(`${todayInNigeria()}T00:00:00Z`) }], skipDuplicates: true });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);
}

/** Call only from a Server Action or Route Handler. */
export async function deleteSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  store.delete(SESSION_COOKIE);
}

export type CurrentUser = {
  id: string;
  /** Null when the farmer logs in only with Google. */
  phone: string | null;
  /** The Google account's email, when one is added. */
  googleEmail: string | null;
  reminderSmsEnabled: boolean;
  /** Urgent phone reminders around a birth (on unless the farmer turned it off). */
  birthAlarm: boolean;
  /** This login. Phone reminders belong to it, so they stop when it ends. */
  sessionId: string;
};

/** Returns the logged-in farmer, or null. Reads the request, so render it inside <Suspense>. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      expiresAt: true,
      user: { select: { id: true, phone: true, googleEmail: true, reminderSmsEnabled: true, blockedAt: true, birthAlarm: true } },
    },
  });
  if (!session) return null;
  // Blocking ends every login; this is the safety net if one is ever left.
  if (session.user.blockedAt) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  const now = Date.now();
  if (session.expiresAt.getTime() <= now) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  // Sliding expiry: push the end date forward, at most once a week to save writes.
  if (session.expiresAt.getTime() - now < (SESSION_DAYS - 7) * DAY_MS) {
    await prisma.session.update({
      where: { id: session.id },
      data: { expiresAt: newExpiry() },
    });
  }

  const { blockedAt: _blocked, ...user } = session.user;
  void _blocked;
  return { ...user, sessionId: session.id };
});

/** Same as getCurrentUser, but sends visitors who are not logged in to the login page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
