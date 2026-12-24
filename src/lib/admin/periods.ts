// Time periods for the admin Overview, in Lagos days. Plain functions, no database.
// Every number is compared with the same length of time just before it, up to the same time of
// day: "Today" (so far) against yesterday up to this time, "7 days" against the 7 days before.

export const PERIODS = { today: 1, "7": 7, "30": 30 } as const;
export type PeriodKey = keyof typeof PERIODS;
/** In this order on screen (number-like keys would otherwise come first). */
export const PERIOD_ORDER: PeriodKey[] = ["today", "7", "30"];
export const PERIOD_LABELS: Record<PeriodKey, string> = { today: "Today", "7": "7 days", "30": "30 days" };
export const toPeriod = (v: string | undefined): PeriodKey => (v && v in PERIODS ? (v as PeriodKey) : "7");

const DAY = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD in Lagos. */
export const lagosIso = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(at);
/** Midnight at the start of this Lagos date (Lagos is UTC+1 all year). */
export const lagosMidnight = (iso: string) => new Date(`${iso}T00:00:00+01:00`);
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** A @db.Date value for Prisma. */
export const dbDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

export type Window = {
  /** From this moment… */
  from: Date;
  /** …up to (not including) this moment. */
  to: Date;
  /** The same as Lagos dates: whole days firstDay … lastDay-1, plus lastDay up to `to`'s time of day. */
  firstDay: string;
  lastDay: string;
};

export function windows(period: PeriodKey, now = new Date()) {
  const days = PERIODS[period];
  const today = lagosIso(now);
  const firstDay = addDays(today, -(days - 1));
  const shift = days * DAY;
  const current: Window = { from: lagosMidnight(firstDay), to: now, firstDay, lastDay: today };
  const before: Window = {
    from: new Date(current.from.getTime() - shift),
    to: new Date(now.getTime() - shift),
    firstDay: addDays(firstDay, -days),
    lastDay: addDays(today, -days),
  };
  return { days, today, current, before };
}

/**
 * Visits are only saved from the day counting started. The first day is only partly counted,
 * so numbers are whole from the next day. A number needs every day it looks at to be whole.
 */
export function countedFrom(firstVisit: Date | null): { since: string; whole: string } | null {
  if (!firstVisit) return null;
  const since = lagosIso(firstVisit);
  return { since, whole: addDays(since, 1) };
}

/** "Came back after week 1": farmers who joined 14 or more days before, and their second week. */
export const COHORT_DAYS_AGO = 14;
/** Days after joining that make the second week: day 7 to day 13. */
export const SECOND_WEEK = [7, 13] as const;

/** Who is in the "came back" group for a window: farmers who joined 14 days before it. */
export function cohortWindow(w: Window): Window {
  const shift = COHORT_DAYS_AGO * DAY;
  return {
    from: new Date(w.from.getTime() - shift),
    to: new Date(w.to.getTime() - shift),
    firstDay: addDays(w.firstDay, -COHORT_DAYS_AGO),
    lastDay: addDays(w.lastDay, -COHORT_DAYS_AGO),
  };
}

/** The first Lagos day a window's "active" number looks at. */
export const activeNeeds = (w: Window) => w.firstDay;
/** The first Lagos day a window's "came back" number looks at: the second week of its first farmers. */
export const cameBackNeeds = (w: Window) => addDays(cohortWindow(w).firstDay, SECOND_WEEK[0]);

/**
 * Whether a number is whole: every day it looks at was counted. If not, the day it will be
 * (each day the window moves on by one day).
 */
export function wholeness(needsFirst: string, whole: string, today: string): { whole: true } | { whole: false; on: string } {
  const gap = Math.round((Date.parse(`${whole}T00:00:00Z`) - Date.parse(`${needsFirst}T00:00:00Z`)) / DAY);
  return gap <= 0 ? { whole: true } : { whole: false, on: addDays(today, gap) };
}
