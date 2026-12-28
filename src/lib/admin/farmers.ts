import "server-only";
import { prisma } from "@/lib/db";
import { ANIMAL_TYPES, type AnimalTypeValue } from "@/lib/animals";
import { STATE_CHOICES } from "@/lib/states";
import type { Prisma } from "@/generated/prisma/client";
import { lateJobs, openJobs } from "./jobs";
import { testAccountIds } from "./overview";
import { addDays, countedFrom, dbDate, lagosIso } from "./periods";
import { maskEmail, maskPhone } from "./staff";

// The admin's Farmers list and one farmer's page. Never PINs, codes, keys or push addresses.

export const PER_PAGE = 25;
/** A reason staff type (block, delete): at least this long, at most NOTE_MAX. */
export const NOTE_MIN = 3;
export const NOTE_MAX = 300;
/** "Not active": did not open Bredda in this many days (today included). */
export const NOT_ACTIVE_DAYS = 14;

export const STATUSES = { all: "Everyone", inactive: `Not active for ${NOT_ACTIVE_DAYS} days`, blocked: "Blocked", locked: "PIN locked" } as const;
export type Status = keyof typeof STATUSES;

export type FarmerFilters = { q: string; state: string; type: string; status: Status; page: number };

export function readFilters(sp: Record<string, string | string[] | undefined>): FarmerFilters {
  const one = (k: string) => {
    const v = sp[k];
    return ((Array.isArray(v) ? v[0] : v) ?? "").trim();
  };
  const status = one("status");
  const state = one("state");
  const type = one("type");
  return {
    q: one("q").slice(0, 100),
    state: state === "none" || STATE_CHOICES.includes(state) ? state : "",
    type: (ANIMAL_TYPES as readonly string[]).includes(type) ? type : "",
    status: status in STATUSES ? (status as Status) : "all",
    page: Math.max(1, Math.min(1000, Number(one("page")) || 1)),
  };
}

/** Search by name, phone (any part, any format), Google email or animal name. */
export function searchWhere(q: string): Prisma.UserWhereInput | null {
  if (!q) return null;
  const or: Prisma.UserWhereInput[] = [
    { name: { contains: q, mode: "insensitive" } },
    { googleEmail: { contains: q, mode: "insensitive" } },
    { animals: { some: { name: { contains: q, mode: "insensitive" } } } },
  ];
  const digits = q.replace(/\D/g, "");
  if (digits.length >= 3 && /^[\d\s+()-]+$/.test(q)) {
    // 0803…, 803…, 234803… and +234803… all find +234803…
    const local = digits.replace(/^234/, "").replace(/^0/, "");
    if (local) or.push({ phone: { contains: local } });
  }
  return { OR: or };
}

export async function listFarmers(f: FarmerFilters, now = new Date()) {
  const today = lagosIso(now);
  const since = dbDate(addDays(today, -(NOT_ACTIVE_DAYS - 1)));
  const and: Prisma.UserWhereInput[] = [];
  const search = searchWhere(f.q);
  if (search) and.push(search);
  if (f.state) and.push({ state: f.state === "none" ? null : f.state });
  if (f.type) and.push({ animals: { some: { type: f.type as AnimalTypeValue } } });
  if (f.status === "inactive") and.push({ farmerDays: { none: { date: { gte: since } } } });
  if (f.status === "blocked") and.push({ blockedAt: { not: null } });
  if (f.status === "locked") and.push({ lockedUntil: { gt: now } });
  const where: Prisma.UserWhereInput = and.length ? { AND: and } : {};

  const [total, rows, tests, firstVisit] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (f.page - 1) * PER_PAGE,
      take: PER_PAGE,
      select: {
        id: true,
        name: true,
        phone: true,
        googleEmail: true,
        state: true,
        createdAt: true,
        blockedAt: true,
        lockedUntil: true,
        _count: { select: { animals: true } },
      },
    }),
    testAccountIds(),
    prisma.farmerDay.findFirst({ orderBy: { firstAt: "asc" }, select: { firstAt: true } }),
  ]);
  const ids = rows.map((r) => r.id);
  const [seen, late] = await Promise.all([
    prisma.farmerDay.groupBy({ by: ["userId"], where: { userId: { in: ids } }, _max: { date: true } }),
    lateJobs(today, { id: { in: ids } }),
  ]);
  const lastSeen = new Map(seen.map((s) => [s.userId, s._max.date ? s._max.date.toISOString().slice(0, 10) : null]));
  const testSet = new Set(tests);
  return {
    total,
    today,
    counting: countedFrom(firstVisit?.firstAt ?? null),
    pages: Math.max(1, Math.ceil(total / PER_PAGE)),
    farmers: rows.map((r) => ({
      id: r.id,
      name: r.name,
      // The list never shows a whole phone number.
      contact: maskPhone(r.phone) ?? r.googleEmail ?? "",
      state: r.state,
      animals: r._count.animals,
      joined: lagosIso(r.createdAt),
      lastSeen: lastSeen.get(r.id) ?? null,
      late: late.byFarmer.get(r.id) ?? 0,
      blocked: !!r.blockedAt,
      locked: !!r.lockedUntil && r.lockedUntil > now,
      test: testSet.has(r.id),
    })),
  };
}

/** How a farmer is named in the History: their name, and a masked phone or email. */
export function farmerLabel(u: { name: string | null; phone: string | null; googleEmail: string | null }): string {
  const contact = maskPhone(u.phone) ?? maskEmail(u.googleEmail) ?? "no phone or email";
  return u.name ? `${u.name} (${contact})` : contact;
}

/** "iPhone · Safari", "Android · Chrome": from the browser's description, nothing more. */
export function deviceLabel(ua: string | null): string {
  if (!ua) return "Unknown phone";
  const device = /iPad/.test(ua) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Other";
  const browser = /SamsungBrowser/.test(ua)
    ? "Samsung Internet"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox|FxiOS/.test(ua)
        ? "Firefox"
        : /CriOS|Chrome/.test(ua)
          ? "Chrome"
          : /Safari/.test(ua)
            ? "Safari"
            : "Browser";
  return `${device} · ${browser}`;
}

/** Everything the farmer's page shows. Null when there is no such farmer. */
export async function farmerDetail(id: string, now = new Date()) {
  const today = lagosIso(now);
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      phone: true,
      googleEmail: true,
      state: true,
      createdAt: true,
      blockedAt: true,
      blockedReason: true,
      lockedUntil: true,
      failedPinAttempts: true,
      reminderSmsEnabled: true,
    },
  });
  if (!user) return null;
  const [animals, jobs, doneJobs, phones, logins, deliveries, sms, lastSeen, tests, loginFails] = await Promise.all([
    prisma.animal.findMany({
      where: { userId: id },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
      select: { id: true, name: true, tagNumber: true, type: true, sex: true, createdAt: true },
    }),
    openJobs(today, { id }),
    prisma.reminder.count({ where: { animal: { userId: id }, status: "DONE" } }),
    prisma.pushSubscription.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, userAgent: true, createdAt: true, lastSentAt: true, failures: true, sessionId: true },
    }),
    prisma.session.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, expiresAt: true, _count: { select: { pushPhones: true } } },
    }),
    prisma.pushDelivery.findMany({
      where: { userId: id },
      orderBy: { sentAt: "desc" },
      take: 30,
      select: { id: true, kind: true, result: true, sentAt: true, shownAt: true, phoneId: true },
    }),
    // Purpose and outcome only: the text can hold a code, so it is never shown.
    prisma.smsLog.findMany({
      where: { OR: [{ userId: id }, ...(user.phone ? [{ phone: user.phone }] : [])] },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, purpose: true, status: true, createdAt: true },
    }),
    prisma.farmerDay.findFirst({ where: { userId: id }, orderBy: { date: "desc" }, select: { date: true } }),
    testAccountIds(),
    user.phone ? prisma.rateLimit.count({ where: { key: `login-fail:phone:${user.phone}`, windowStart: { gt: new Date(now.getTime() - 3600_000) } } }) : 0,
  ]);
  const shown = await prisma.pushDelivery.groupBy({
    by: ["phoneId"],
    where: { userId: id, shownAt: { not: null } },
    _max: { shownAt: true },
  });
  const lastShown = new Map(shown.map((s) => [s.phoneId, s._max.shownAt]));
  return {
    today,
    user,
    test: tests.includes(id),
    label: farmerLabel(user),
    lastSeen: lastSeen ? lastSeen.date.toISOString().slice(0, 10) : null,
    locked: !!user.lockedUntil && user.lockedUntil > now,
    pinTrouble: (!!user.lockedUntil && user.lockedUntil > now) || user.failedPinAttempts > 0 || loginFails > 0,
    animals,
    jobs,
    doneJobs,
    phones: phones.map((p) => ({ ...p, device: deviceLabel(p.userAgent), lastShown: lastShown.get(p.id) ?? null })),
    logins,
    deliveries,
    sms,
  };
}
