import "server-only";
import { prisma } from "@/lib/db";
import { normalizeNigerianPhone } from "@/lib/phone";
import { jobState } from "@/lib/push-messages";
import { jobDate } from "@/lib/reminders";
import {
  SECOND_WEEK,
  activeNeeds,
  addDays,
  cameBackNeeds,
  cohortWindow,
  countedFrom,
  dbDate,
  lagosIso,
  wholeness,
  windows,
  type PeriodKey,
  type Window,
} from "./periods";

// The admin Overview's numbers. Test accounts (ADMIN_TEST_ACCOUNTS) are always left out.

/** The farmers listed in ADMIN_TEST_ACCOUNTS (phone numbers and Google emails, comma-separated). */
export async function testAccountIds(): Promise<string[]> {
  const entries = (process.env.ADMIN_TEST_ACCOUNTS ?? "").split(",").map((e) => e.trim()).filter(Boolean);
  const emails = entries.filter((e) => e.includes("@")).map((e) => e.toLowerCase());
  const phones = entries.filter((e) => !e.includes("@")).map(normalizeNigerianPhone).filter((p): p is string => !!p);
  if (!emails.length && !phones.length) return [];
  const users = await prisma.user.findMany({
    where: { OR: [{ phone: { in: phones } }, { googleEmail: { in: emails, mode: "insensitive" } }] },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

/** A number for this period and the one before. `before` is null when it cannot be known yet. */
export type Compared = { now: number; before: number | null };
/** A number that needs visits, which were only saved from a certain day. */
export type Counted<T> = { ready: true; value: T; beforeOn: string | null } | { ready: false; on: string };
export type CameBack = { back: number; of: number };
/** How many of a group did something: "40% (8 of 20)". */
export type Share = { yes: number; of: number };

export type Overview = {
  period: PeriodKey;
  today: string;
  /** Lagos date visits were first saved, and the day numbers are whole from. Null: none saved yet. */
  counting: { since: string; whole: string } | null;
  testAccounts: number;
  farmers: number;
  active: Counted<Compared>;
  newFarmers: Compared;
  /** New farmers in the period who saved at least one animal (before: by the same point). */
  addedAnimal: { now: Share; before: Share };
  cameBack: Counted<{ now: CameBack; before: CameBack | null }>;
  /** Who is in the "came back" group: joined between these Lagos dates. */
  cameBackJoined: { first: string; last: string };
  animals: Compared;
  crossings: Compared;
  births: Compared;
  jobsDone: Compared;
  lateJobs: { jobs: number; farmers: number };
  phones: { phones: number; farmers: number; added: Compared };
};

export async function overview(period: PeriodKey, now = new Date()): Promise<Overview> {
  const { today, current, before } = windows(period, now);
  const excluded = await testAccountIds();
  const notTest = excluded.length ? { notIn: excluded } : undefined;
  const user = { id: notTest };
  const within = (w: Window) => ({ gte: w.from, lt: w.to });

  const firstVisit = await prisma.farmerDay.findFirst({ orderBy: { firstAt: "asc" }, select: { firstAt: true } });
  const counting = countedFrom(firstVisit?.firstAt ?? null);

  const compared = async (count: (w: Window) => Promise<number>): Promise<Compared> => {
    const [a, b] = await Promise.all([count(current), count(before)]);
    return { now: a, before: b };
  };

  /** Farmers who opened Bredda in the window: whole days, and its last day up to the window's time. */
  const activeIn = async (w: Window) => {
    const rows = await prisma.farmerDay.findMany({
      where: {
        userId: notTest,
        OR: [
          { date: { gte: dbDate(w.firstDay), lt: dbDate(w.lastDay) } },
          { date: dbDate(w.lastDay), firstAt: { lt: w.to } },
        ],
      },
      distinct: ["userId"],
      select: { userId: true },
    });
    return rows.length;
  };

  /** Of the farmers who joined 14 days before the window, how many opened Bredda in their second week. */
  const cameBackIn = async (w: Window): Promise<CameBack> => {
    const c = cohortWindow(w);
    const farmers = await prisma.user.findMany({
      where: { id: notTest, createdAt: { gte: c.from, lt: c.to } },
      select: {
        createdAt: true,
        farmerDays: { where: { date: { gte: dbDate(addDays(c.firstDay, SECOND_WEEK[0])) } }, select: { date: true } },
      },
    });
    let back = 0;
    for (const f of farmers) {
      const joined = lagosIso(f.createdAt);
      const [first, last] = [addDays(joined, SECOND_WEEK[0]), addDays(joined, SECOND_WEEK[1])];
      if (f.farmerDays.some((d) => {
        const iso = d.date.toISOString().slice(0, 10);
        return iso >= first && iso <= last;
      })) back++;
    }
    return { back, of: farmers.length };
  };

  /** New farmers in the window, and how many of them had saved an animal by the window's end. */
  const addedAnimalIn = async (w: Window): Promise<Share> => {
    const [of, yes] = await Promise.all([
      prisma.user.count({ where: { id: notTest, createdAt: within(w) } }),
      prisma.user.count({ where: { id: notTest, createdAt: within(w), animals: { some: { createdAt: { lt: w.to } } } } }),
    ]);
    return { yes, of };
  };

  const counted = async <T,>(needs: (w: Window) => string, get: (w: Window) => Promise<T>) => {
    if (!counting) return { ready: false as const, on: addDays(today, 1) };
    const nowOk = wholeness(needs(current), counting.whole, today);
    if (!nowOk.whole) return { ready: false as const, on: nowOk.on };
    const beforeOk = wholeness(needs(before), counting.whole, today);
    const [a, b] = await Promise.all([get(current), beforeOk.whole ? get(before) : Promise.resolve(null)]);
    return { ready: true as const, value: { now: a, before: b } as { now: T; before: T | null }, beforeOn: beforeOk.whole ? null : beforeOk.on };
  };

  const [farmers, active, newFarmers, addedNow, addedBefore, cameBack, animals, crossings, births, jobsDone, lateJobs, phones, added] = await Promise.all([
    prisma.user.count({ where: { id: notTest } }),
    counted(activeNeeds, activeIn),
    compared((w) => prisma.user.count({ where: { id: notTest, createdAt: within(w) } })),
    addedAnimalIn(current),
    addedAnimalIn(before),
    counted(cameBackNeeds, cameBackIn),
    compared((w) => prisma.animal.count({ where: { user, createdAt: within(w) } })),
    compared((w) => prisma.breedingEvent.count({ where: { type: "SERVED", animal: { user }, createdAt: within(w) } })),
    compared((w) => prisma.breedingEvent.count({ where: { type: "GAVE_BIRTH", animal: { user }, createdAt: within(w) } })),
    compared((w) => prisma.reminder.count({ where: { status: "DONE", animal: { user }, completedAt: within(w) } })),
    late(today, notTest),
    prisma.pushSubscription.findMany({ where: { userId: notTest }, select: { userId: true } }),
    compared((w) => prisma.pushSubscription.count({ where: { userId: notTest, createdAt: within(w) } })),
  ]);

  const c = cohortWindow(current);
  return {
    period,
    today,
    counting,
    testAccounts: excluded.length,
    farmers,
    active,
    newFarmers,
    addedAnimal: { now: addedNow, before: addedBefore },
    cameBack,
    cameBackJoined: { first: c.firstDay, last: c.lastDay },
    animals,
    crossings,
    births,
    jobsDone,
    lateJobs,
    phones: { phones: phones.length, farmers: new Set(phones.map((p) => p.userId)).size, added },
  };
}

/** Jobs late right now: open jobs on the farmer's Today page whose day has passed (same rules). */
async function late(today: string, notTest: { notIn: string[] } | undefined) {
  const pending = await prisma.reminder.findMany({
    where: {
      dueDate: { lt: dbDate(today) },
      animal: { user: { id: notTest } },
      OR: [{ status: "PENDING" }, { type: "BIRTH_DUE", status: "DONE", resultEventId: null }],
    },
    select: {
      id: true,
      type: true,
      dueDate: true,
      status: true,
      snoozedUntil: true,
      resultEventId: true,
      animal: {
        select: {
          id: true,
          userId: true,
          name: true,
          tagNumber: true,
          type: true,
          breedingEvents: { select: { type: true, date: true, createdAt: true }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 20 },
        },
      },
    },
  });
  const farmers = new Set<string>();
  let jobs = 0;
  for (const r of pending) {
    if (jobState(r, today) !== "open") continue;
    const due = r.dueDate.toISOString().slice(0, 10);
    const snoozed = r.snoozedUntil?.toISOString().slice(0, 10) ?? null;
    if (jobDate(r.type, due, r.animal.type, today, snoozed) < today) {
      jobs++;
      farmers.add(r.animal.userId);
    }
  }
  return { jobs, farmers: farmers.size };
}
