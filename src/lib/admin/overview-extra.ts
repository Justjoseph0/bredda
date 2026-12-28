import "server-only";
import { prisma } from "@/lib/db";
import { addDays } from "@/lib/breeding";
import { CRON_JOBS, type CronJob } from "@/lib/cron-run";
import { jobSelect } from "./jobs";
import { jobState } from "@/lib/push-messages";
import { birthDateFor, isBirthOverdue } from "@/lib/reminders";
import { maskEmail, maskPhone } from "./staff";
import { testAccountIds } from "./overview";

// The Overview's charts, "Needs attention" and "What just happened". Test accounts are left out
// everywhere (ADMIN_TEST_ACCOUNTS), like the numbers above them.

export type DayCount = { date: string; value: number };
export type DayPair = { date: string; a: number; b: number };

/** Every day from `from` to `to` (Lagos dates), with the counts found (0 when none). */
function fill(from: string, to: string, rows: { d: string; n: number }[]): DayCount[] {
  const by = new Map(rows.map((r) => [r.d, Number(r.n)]));
  const out: DayCount[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, value: by.get(d) ?? 0 });
  return out;
}

/**
 * Per day, the last `days` days to today: farmers who opened Bredda (only from the day visits
 * were first counted), new farmers, crossings and births saved that day.
 */
export async function overviewSeries(today: string, days: number, countingSince: string | null) {
  const from = addDays(today, -(days - 1));
  const excluded = await testAccountIds();
  const fromDate = new Date(`${from}T00:00:00Z`);
  // Saved times are UTC; Lagos is UTC+1 all year.
  const [active, joined, events] = await Promise.all([
    prisma.$queryRaw<{ d: string; n: number }[]>`
      SELECT to_char(date, 'YYYY-MM-DD') d, count(*)::int n FROM "FarmerDay"
      WHERE date >= ${fromDate} AND NOT ("userId" = ANY(${excluded})) GROUP BY 1`,
    prisma.$queryRaw<{ d: string; n: number }[]>`
      SELECT to_char(("createdAt" + interval '1 hour')::date, 'YYYY-MM-DD') d, count(*)::int n FROM "User"
      WHERE "createdAt" + interval '1 hour' >= ${fromDate} AND NOT (id = ANY(${excluded})) GROUP BY 1`,
    prisma.$queryRaw<{ d: string; type: string; n: number }[]>`
      SELECT to_char((e."createdAt" + interval '1 hour')::date, 'YYYY-MM-DD') d, e.type::text, count(*)::int n
      FROM "BreedingEvent" e JOIN "Animal" a ON a.id = e."animalId"
      WHERE e.type IN ('SERVED', 'GAVE_BIRTH') AND e."createdAt" + interval '1 hour' >= ${fromDate} AND NOT (a."userId" = ANY(${excluded}))
      GROUP BY 1, 2`,
  ]);
  const activeFrom = countingSince && countingSince > from ? countingSince : from;
  const crossings = fill(from, today, events.filter((e) => e.type === "SERVED"));
  const births = fill(from, today, events.filter((e) => e.type === "GAVE_BIRTH"));
  return {
    active: countingSince ? fill(activeFrom, today, active) : [],
    newFarmers: fill(from, today, joined),
    breeding: crossings.map((c, i): DayPair => ({ date: c.date, a: c.value, b: births[i].value })),
  };
}

export type Attention = { key: string; tone: "critical" | "serious" | "warning"; title: string; detail: string; href?: string; action?: string };

const JOB_NAMES: Record<CronJob, string> = {
  "send-reminders": "7am reminder texts",
  "push-morning": "7am phone reminders",
  "birth-alarm": "1pm birth alarm",
  "push-evening": "6pm phone reminders",
};
/** Lagos hour by which each job has surely run (Vercel starts it within the hour, plus one). */
const DUE_BY: Record<CronJob, number> = { "send-reminders": 9, "push-morning": 9, "birth-alarm": 15, "push-evening": 20 };
/** A run not finished this long after it started has broken. */
const STUCK_MS = 30 * 60_000;

const lagosHour = (now: Date) => (now.getUTCHours() + 1) % 24;
const dayWord = (iso: string, today: string) => (iso === today ? "today" : "yesterday");

export async function needsAttention(today: string, now = new Date()): Promise<Attention[]> {
  const yesterday = addDays(today, -1);
  const excluded = await testAccountIds();
  const notTest = { id: { notIn: excluded } };
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const [runs, firstRun, phoneRows, births, sms] = await Promise.all([
    prisma.cronRun.findMany({ where: { date: { gte: new Date(`${yesterday}T00:00:00Z`) } }, select: { job: true, date: true, startedAt: true, finishedAt: true } }),
    prisma.cronRun.findFirst({ orderBy: { date: "asc" }, select: { date: true } }),
    // Phones sent 3 or more messages in a week that showed none of them.
    prisma.pushDelivery.groupBy({
      by: ["phoneId"],
      where: { sentAt: { gte: weekAgo }, result: "SENT", phoneId: { not: null }, user: notTest },
      _count: { _all: true, shownAt: true },
    }),
    prisma.reminder.findMany({
      where: { type: "BIRTH_DUE", resultEventId: null, status: { in: ["PENDING", "DONE"] }, dueDate: { lt: new Date(`${addDays(today, -7)}T00:00:00Z`) }, animal: { user: notTest } },
      select: jobSelect,
    }),
    prisma.smsLog.groupBy({ by: ["status"], where: { createdAt: { gte: dayAgo }, status: { in: ["SENT", "FAILED"] } }, _count: { _all: true } }),
  ]);
  const out: Attention[] = [];

  // Daily jobs: not run, or started and never finished. Only from the day runs were first noted.
  const tracked = firstRun?.date.toISOString().slice(0, 10) ?? null;
  if (tracked) {
    for (const day of [yesterday, today]) {
      if (day < tracked) continue;
      for (const job of CRON_JOBS) {
        if (day === today && lagosHour(now) < DUE_BY[job]) continue;
        const run = runs.find((r) => r.job === job && r.date.toISOString().slice(0, 10) === day);
        if (!run) {
          out.push({ key: `run-${job}-${day}`, tone: "critical", title: `The ${JOB_NAMES[job]} did not run ${dayWord(day, today)}`, detail: "Vercel did not start the job. Check Cron Jobs in the Vercel project." });
        } else if (!run.finishedAt && now.getTime() - run.startedAt.getTime() > STUCK_MS) {
          out.push({ key: `stuck-${job}-${day}`, tone: "critical", title: `The ${JOB_NAMES[job]} did not finish ${dayWord(day, today)}`, detail: "It started but stopped part way. Check the logs in Vercel." });
        }
      }
    }
  }

  // Births more than 7 days late that nobody has answered.
  const late = births.filter((r) => {
    const due = r.dueDate.toISOString().slice(0, 10);
    return isBirthOverdue(r.type, due, r.animal.type, today) && jobState(r, today) !== "closed" && birthDateFor(due, r.animal.type) < addDays(today, -7);
  });
  if (late.length) {
    const names = late.slice(0, 3).map((r) => r.animal.name ?? `Tag ${r.animal.tagNumber ?? "?"}`);
    out.push({
      key: "births",
      tone: "serious",
      title: `${late.length} ${late.length === 1 ? "birth" : "births"} more than 7 days late`,
      detail: `Nobody has said if ${names.join(", ")}${late.length > 3 ? ` and ${late.length - 3} more` : ""} gave birth.`,
      href: "/admin/farmers",
      action: "Find the farmers",
    });
  }

  // Phones that got messages but showed none: a real problem (not "nothing sent").
  const silent = phoneRows.filter((p) => p._count._all >= 3 && p._count.shownAt === 0).length;
  if (silent) {
    out.push({ key: "phones", tone: "warning", title: `${silent} ${silent === 1 ? "phone is" : "phones are"} not showing messages`, detail: "Sent 3 or more times this week, shown none." });
  }

  // SMS failing: 10% or more of the last day's texts, and at least 2.
  const failed = sms.find((s) => s.status === "FAILED")?._count._all ?? 0;
  const total = sms.reduce((t, s) => t + s._count._all, 0);
  if (failed >= 2 && failed / total >= 0.1) {
    out.push({ key: "sms", tone: "warning", title: "SMS failing", detail: `${failed} of ${total} texts failed in the last day (${Math.round((failed / total) * 100)}%).` });
  }
  return out;
}

export type FeedItem = { at: Date; who: string; what: string; kind: "farmer" | "animal" | "breeding" | "admin"; href?: string };
/** What an item is, for putting the same things together: joined, phone, animal, SERVED… */
type Raw = FeedItem & { group: string; userId?: string };

const who = (u: { name: string | null; phone: string | null; googleEmail: string | null }) => u.name ?? maskPhone(u.phone) ?? maskEmail(u.googleEmail) ?? "A farmer";
const EVENT_WHAT: Record<string, (a: string) => string> = {
  SERVED: (a) => `crossed ${a}`,
  GAVE_BIRTH: (a) => `recorded a birth for ${a}`,
  PREGNANCY_CONFIRMED: (a) => `said ${a} is pregnant`,
  NOT_PREGNANT: (a) => `said ${a} is not pregnant`,
  IN_HEAT: (a) => `saw ${a} on heat`,
};
const animalName = (a: { name: string | null; tagNumber: string | null }) => a.name ?? `Tag ${a.tagNumber ?? "?"}`;

/** "8 farmers turned on phone reminders": what a run of the same thing says. */
const GROUPED: Record<string, (count: number, farmers: number) => string> = {
  joined: (c) => `${c} farmers joined Bredda`,
  phone: (c, f) => `${f} farmers turned on phone reminders${c > f ? ` (${c} phones)` : ""}`,
  animal: (c, f) => `${c} animals added${f > 1 ? ` by ${f} farmers` : ""}`,
  SERVED: (c, f) => `${c} crossings saved${f > 1 ? ` by ${f} farmers` : ""}`,
  GAVE_BIRTH: (c, f) => `${c} births recorded${f > 1 ? ` by ${f} farmers` : ""}`,
  PREGNANCY_CONFIRMED: (c) => `${c} animals said to be pregnant`,
  NOT_PREGNANT: (c) => `${c} animals said to be not pregnant`,
  IN_HEAT: (c) => `${c} animals seen on heat`,
};

/** Puts back-to-back items of the same kind together, so one busy thing does not fill the list. */
function grouped(items: Raw[]): FeedItem[] {
  const out: FeedItem[] = [];
  for (let i = 0; i < items.length; ) {
    let j = i + 1;
    while (j < items.length && items[j].group === items[i].group && GROUPED[items[i].group]) j++;
    const run = items.slice(i, j);
    if (run.length === 1) {
      const r = run[0];
      out.push({ at: r.at, who: r.who, what: r.what, kind: r.kind, href: r.href });
    } else {
      const farmers = new Set(run.map((r) => r.userId)).size;
      const sameFarmer = farmers === 1 && run[0].href;
      out.push({
        at: run[0].at,
        who: sameFarmer ? run[0].who : "",
        what: sameFarmer && run[0].group === "animal" ? `added ${run.length} animals` : GROUPED[run[0].group](run.length, farmers),
        kind: run[0].kind,
        href: sameFarmer ? run[0].href : undefined,
      });
    }
    i = j;
  }
  return out;
}

/** The latest things farmers and staff did, newest first, the same things together. */
export async function recentFeed(limit = 8): Promise<FeedItem[]> {
  const excluded = await testAccountIds();
  const notTest = { id: { notIn: excluded } };
  const user = { select: { id: true, name: true, phone: true, googleEmail: true } };
  // More of each than shown: runs of the same thing become one line.
  const take = limit * 5;
  const [joined, animals, events, phones, staff] = await Promise.all([
    prisma.user.findMany({ where: notTest, orderBy: { createdAt: "desc" }, take, select: { id: true, name: true, phone: true, googleEmail: true, state: true, createdAt: true } }),
    prisma.animal.findMany({ where: { user: notTest }, orderBy: { createdAt: "desc" }, take, select: { name: true, tagNumber: true, createdAt: true, user } }),
    prisma.breedingEvent.findMany({ where: { animal: { user: notTest } }, orderBy: { createdAt: "desc" }, take, select: { type: true, createdAt: true, animal: { select: { name: true, tagNumber: true, user } } } }),
    prisma.pushSubscription.findMany({ where: { user: notTest }, orderBy: { createdAt: "desc" }, take, select: { createdAt: true, user } }),
    prisma.adminAudit.findMany({ where: { action: { in: ["message_sent", "message_scheduled"] } }, orderBy: { at: "desc" }, take, select: { at: true, staffEmail: true, details: true, action: true } }),
  ]);
  const items: Raw[] = [
    ...joined.map((u) => ({ at: u.createdAt, who: who(u), what: u.state ? `joined, from ${u.state}` : "joined Bredda", kind: "farmer" as const, href: `/admin/farmers/${u.id}`, group: "joined", userId: u.id })),
    ...animals.map((a) => ({ at: a.createdAt, who: who(a.user), what: `added ${animalName(a)}`, kind: "animal" as const, href: `/admin/farmers/${a.user.id}`, group: "animal", userId: a.user.id })),
    ...events.map((e) => ({
      at: e.createdAt,
      who: who(e.animal.user),
      what: (EVENT_WHAT[e.type] ?? ((a: string) => `recorded ${a}`))(animalName(e.animal)),
      kind: "breeding" as const,
      href: `/admin/farmers/${e.animal.user.id}`,
      group: e.type,
      userId: e.animal.user.id,
    })),
    ...phones.map((p) => ({ at: p.createdAt, who: who(p.user), what: "turned on phone reminders", kind: "farmer" as const, href: `/admin/farmers/${p.user.id}`, group: "phone", userId: p.user.id })),
    ...staff.map((s) => ({ at: s.at, who: "Staff", what: (s.action === "message_sent" ? "sent " : "scheduled ") + (s.details ?? "a message"), kind: "admin" as const, href: "/admin/messages", group: `staff-${s.at.getTime()}` })),
  ];
  return grouped(items.sort((a, b) => b.at.getTime() - a.at.getTime())).slice(0, limit);
}
