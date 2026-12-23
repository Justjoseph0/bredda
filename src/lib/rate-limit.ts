import "server-only";
import { headers } from "next/headers";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

// Counters kept in the database (table "RateLimit"), one row per key per time window.
// Fixed windows: the hour starting on the hour, or the day in Nigerian time.

type Db = PrismaClient | Prisma.TransactionClient;
export type Window = "hour" | "day";

const HOUR = 60 * 60_000;
const NIGERIA_OFFSET = HOUR; // UTC+1 all year

export function windowStart(window: Window, now = Date.now()): Date {
  if (window === "hour") return new Date(Math.floor(now / HOUR) * HOUR);
  const day = 24 * HOUR;
  return new Date(Math.floor((now + NIGERIA_OFFSET) / day) * day - NIGERIA_OFFSET);
}

/** Minutes until the current window ends, at least 1. */
export function minutesLeft(window: Window, now = Date.now()): number {
  const length = window === "hour" ? HOUR : 24 * HOUR;
  return Math.max(1, Math.ceil((windowStart(window, now).getTime() + length - now) / 60_000));
}

/** Adds one to the counter and returns the new count. */
export async function hit(db: Db, key: string, window: Window): Promise<number> {
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "windowStart", "count")
    VALUES (${key}, ${windowStart(window)}, 1)
    ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimit"."count" + 1
    RETURNING "count"`;
  return Number(rows[0].count);
}

/** Takes one off the counter (never below 0): a code VerifyNow refused to send is not counted. */
export async function giveBack(db: Db, key: string, window: Window): Promise<void> {
  await db.rateLimit.updateMany({
    where: { key, windowStart: windowStart(window), count: { gt: 0 } },
    data: { count: { decrement: 1 } },
  });
}

/** The counter's value now, without changing it. */
export async function peek(db: Db, key: string, window: Window): Promise<number> {
  const row = await db.rateLimit.findUnique({
    where: { key_windowStart: { key, windowStart: windowStart(window) } },
    select: { count: true },
  });
  return row?.count ?? 0;
}

/** Deletes counters older than two days. Called by the daily job. */
export async function deleteOldCounters(db: Db): Promise<number> {
  const { count } = await db.rateLimit.deleteMany({
    where: { windowStart: { lt: new Date(Date.now() - 2 * 24 * HOUR) } },
  });
  return count;
}

/**
 * The visitor's IP address. On Vercel the first x-forwarded-for entry is set by
 * Vercel itself and can be trusted. On another host, make sure its proxy overwrites
 * x-forwarded-for, or a visitor could fake it and dodge the per-IP limits.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip")?.trim() || "unknown";
}
