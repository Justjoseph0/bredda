// Pure reminder rules. No server-only imports, and relative imports only,
// so this file can be tested and used by scripts on its own.
import { type AnimalTypeValue } from "./animals";
import {
  GESTATION_DAYS,
  addDays,
  daysBetween,
  sortNewestFirst,
  type EventTypeValue,
} from "./breeding";

export const REMINDER_TYPES = ["HEAT_CHECK", "PREGNANCY_CHECK", "BIRTH_DUE"] as const;
export type ReminderTypeValue = (typeof REMINDER_TYPES)[number];

export const REMINDER_LABELS: Record<ReminderTypeValue, string> = {
  HEAT_CHECK: "Check for heat",
  PREGNANCY_CHECK: "Check if pregnant",
  BIRTH_DUE: "Get ready for birth",
};

export const HEAT_CYCLE_DAYS = 21;
export const PREGNANCY_CHECK_DAYS = 28;
export const BIRTH_WARNING_DAYS = 7;

/**
 * A new reminder is only created while it can still help. This stops a farmer who
 * records an old event from getting a pile of reminders that are long past.
 * Reminders that already exist are never removed for being late.
 */
const USEFUL_FOR_DAYS: Record<ReminderTypeValue, number> = {
  HEAT_CHECK: 3,
  PREGNANCY_CHECK: 14,
  BIRTH_DUE: BIRTH_WARNING_DAYS, // until the expected birth date
};

export type EventForPlan = { id: string; type: EventTypeValue; date: Date; createdAt: Date };

export type PlannedReminder = {
  type: ReminderTypeValue;
  /** YYYY-MM-DD */
  dueDate: string;
  sourceEventId: string;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * The reminders a female should have right now, worked out from her events.
 * The latest event decides:
 *
 * - In heat: check for the next heat 21 days later.
 * - Served: check for heat on day 21, check pregnancy on day 28,
 *   and get ready for birth 7 days before the due date.
 * - Pregnancy confirmed: only the birth reminder from the service in this cycle.
 * - Not pregnant, gave birth, or no events: nothing.
 */
export function planReminders(events: EventForPlan[], animalType: AnimalTypeValue): PlannedReminder[] {
  const sorted = sortNewestFirst(events);
  const latest = sorted[0];
  if (!latest) return [];

  if (latest.type === "IN_HEAT") {
    return [{ type: "HEAT_CHECK", dueDate: addDays(iso(latest.date), HEAT_CYCLE_DAYS), sourceEventId: latest.id }];
  }

  const birthReminder = (service: EventForPlan): PlannedReminder => ({
    type: "BIRTH_DUE",
    dueDate: addDays(iso(service.date), GESTATION_DAYS[animalType] - BIRTH_WARNING_DAYS),
    sourceEventId: service.id,
  });

  if (latest.type === "SERVED") {
    const served = iso(latest.date);
    return [
      { type: "HEAT_CHECK", dueDate: addDays(served, HEAT_CYCLE_DAYS), sourceEventId: latest.id },
      { type: "PREGNANCY_CHECK", dueDate: addDays(served, PREGNANCY_CHECK_DAYS), sourceEventId: latest.id },
      birthReminder(latest),
    ];
  }

  if (latest.type === "PREGNANCY_CONFIRMED") {
    // Same cycle walk as the status: back to the service, stopping at a cycle end.
    for (const e of sorted) {
      if (e.type === "SERVED") return [birthReminder(e)];
      if (e.type === "GAVE_BIRTH" || e.type === "NOT_PREGNANT" || e.type === "IN_HEAT") break;
    }
    return [];
  }

  return [];
}

/** Whether a reminder that does not exist yet is still worth creating today. */
export function stillUseful(r: Pick<PlannedReminder, "type" | "dueDate">, todayIso: string): boolean {
  return daysBetween(r.dueDate, todayIso) <= USEFUL_FOR_DAYS[r.type];
}

export type ExistingReminder = {
  id: string;
  type: ReminderTypeValue;
  dueDate: Date;
  status: "PENDING" | "DONE" | "CANCELLED";
  sourceEventId: string | null;
};

const key = (r: { type: string; dueDate: string; sourceEventId: string | null }) =>
  `${r.type}|${r.dueDate}|${r.sourceEventId ?? ""}`;

/**
 * Compares the plan with what is saved and says what to change:
 * - pending reminders that are no longer in the plan are cancelled,
 * - planned reminders with no pending or done row are created, if still useful.
 * A reminder the farmer already marked done is never created again.
 */
export function diffReminders(
  plan: PlannedReminder[],
  existing: ExistingReminder[],
  todayIso: string,
): { cancelIds: string[]; create: PlannedReminder[] } {
  const planned = new Set(plan.map(key));
  const kept = new Set<string>();
  const cancelIds: string[] = [];

  for (const r of existing) {
    const k = key({ type: r.type, dueDate: iso(r.dueDate), sourceEventId: r.sourceEventId });
    if (r.status === "PENDING") {
      if (planned.has(k) && !kept.has(k)) kept.add(k);
      else cancelIds.push(r.id); // no longer right, or a duplicate
    } else if (r.status === "DONE") {
      kept.add(k);
    }
  }

  const create = plan.filter((p) => !kept.has(key(p)) && stillUseful(p, todayIso));
  return { cancelIds, create };
}

/** "Today", "3 days late", "12 Dec 2026 (in 12 days)" */
export function reminderWhen(todayIso: string, dueIso: string): { text: string; late: boolean } {
  const d = daysBetween(todayIso, dueIso);
  if (d === 0) return { text: "Today", late: false };
  if (d < 0) return { text: `${-d} ${d === -1 ? "day" : "days"} late`, late: true };
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${dueIso}T00:00:00Z`));
  return { text: `${date} (${d === 1 ? "tomorrow" : `in ${d} days`})`, late: false };
}

/** Extra line for the birth reminder: the expected birth date. */
export function birthDateFor(reminderDueIso: string): string {
  return addDays(reminderDueIso, BIRTH_WARNING_DAYS);
}
