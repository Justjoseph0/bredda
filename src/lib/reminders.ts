// Pure reminder rules. No server-only imports, and relative imports only,
// so this file can be tested and used by scripts on its own.
import { type AnimalTypeValue } from "./animals";
import {
  GESTATION_DAYS,
  addDays,
  daysBetween,
  formatDate,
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

export type ReminderAnswer = "YES" | "NO" | "NOT_SURE" | "NOT_YET";

export type ReminderQuestion = {
  question: string;
  answers: { answer: ReminderAnswer; label: string }[];
};

/**
 * The question asked when a farmer marks a check as done. Reminders without one
 * (getting ready for birth) are just marked done.
 */
export const REMINDER_QUESTIONS: Partial<Record<ReminderTypeValue, ReminderQuestion>> = {
  HEAT_CHECK: {
    question: "Is she on heat?",
    answers: [
      { answer: "YES", label: "Yes" },
      { answer: "NO", label: "No" },
    ],
  },
  PREGNANCY_CHECK: {
    question: "Is she pregnant?",
    answers: [
      { answer: "YES", label: "Yes" },
      { answer: "NO", label: "No" },
      { answer: "NOT_SURE", label: "Not sure" },
    ],
  },
};

/** The heat check that follows a crossing: if she is on heat again, the crossing did not take. */
export const HEAT_AGAIN_QUESTION: ReminderQuestion = {
  question: "Is she on heat again?",
  answers: REMINDER_QUESTIONS.HEAT_CHECK!.answers,
};

/**
 * Days until a job answered "Not sure" (pregnancy check) or "Not yet" (birth) is asked again.
 * Until then it is hidden from Today and from the phone reminders.
 */
export const ASK_AGAIN_DAYS: Partial<Record<ReminderTypeValue, number>> = { PREGNANCY_CHECK: 7, BIRTH_DUE: 1 };

/** True while a job waits to be asked again ("Not sure", "Not yet"). */
export function isWaiting(snoozedUntil: string | null | undefined, todayIso: string): boolean {
  return !!snoozedUntil && snoozedUntil > todayIso;
}

/** True when the job was answered "Not sure" / "Not yet" today (so Today lists it with Undo). */
export function answeredToday(type: ReminderTypeValue, snoozedUntil: string | null | undefined, todayIso: string): boolean {
  const days = ASK_AGAIN_DAYS[type];
  return !!snoozedUntil && days !== undefined && snoozedUntil === addDays(todayIso, days);
}

/** "We'll ask you again on 31 Dec". */
export function askAgainText(snoozedUntil: string, todayIso?: string): string {
  if (todayIso && snoozedUntil === addDays(todayIso, 1)) return "We’ll ask you again tomorrow";
  return `We’ll ask you again on ${formatDate(snoozedUntil).replace(/ \d{4}$/, "")}`;
}

/**
 * Once the expected birth date has passed, "Get ready for birth" becomes this question.
 * Yes records the birth on the date the farmer picks; Not yet asks again tomorrow.
 */
export const BIRTH_QUESTION: ReminderQuestion = {
  question: "Has she given birth?",
  answers: [
    { answer: "YES", label: "Yes" },
    { answer: "NOT_YET", label: "Not yet" },
  ],
};

/** True for a "Get ready for birth" reminder whose expected birth date is before today. */
export function isBirthOverdue(
  type: ReminderTypeValue,
  dueIso: string,
  animalType: AnimalTypeValue,
  todayIso: string,
): boolean {
  // From the birth date itself: she may give birth that day (and the birth alarm asks it then).
  return type === "BIRTH_DUE" && birthDateFor(dueIso, animalType) <= todayIso;
}

/** The day she was served, worked back from a birth reminder's due date. */
export function serviceDateFor(birthReminderDueIso: string, animalType: AnimalTypeValue): string {
  return addDays(birthDateFor(birthReminderDueIso, animalType), -GESTATION_DAYS[animalType]);
}

/**
 * Whether a birth reminder should ask "Has she given birth?" right now: her expected
 * birth date has passed, no birth is recorded (her cycle is still open, so she is not
 * back on heat, not pregnant, or already given birth), and the reminder belongs to that
 * cycle. It asks whether the reminder is still open or "Get ready for birth" was
 * already marked done. It stops once the answer recorded a birth.
 *
 * `status` is her status worked out from all her events (computeStatus).
 */
export function asksAboutBirth(
  r: { type: ReminderTypeValue; status: string; dueDate: string; resultEventId: string | null },
  status: { dueDate: string | null },
  animalType: AnimalTypeValue,
  todayIso: string,
): boolean {
  return (
    r.type === "BIRTH_DUE" &&
    (r.status === "PENDING" || r.status === "DONE") &&
    r.resultEventId === null &&
    status.dueDate !== null &&
    status.dueDate <= todayIso &&
    birthDateFor(r.dueDate, animalType) === status.dueDate
  );
}

/**
 * The day a job counts from when saying how late it is. For "Has she given birth?" that
 * is her expected birth date, not the earlier "Get ready for birth" date. A pregnancy check
 * answered "Not sure" counts from the day it is asked again, so it never comes back as late.
 */
export function jobDate(
  type: ReminderTypeValue,
  dueIso: string,
  animalType: AnimalTypeValue,
  todayIso: string,
  snoozedUntil?: string | null,
): string {
  if (isBirthOverdue(type, dueIso, animalType, todayIso)) return birthDateFor(dueIso, animalType);
  if (type === "PREGNANCY_CHECK" && snoozedUntil && snoozedUntil > dueIso) return snoozedUntil;
  return dueIso;
}

/** Jobs are shown in red only when more than this many days late. */
export const RED_AFTER_DAYS_LATE = 3;

/** Days late (0 when due today or later), "25 days late" / "Due today" / "in 5 days" style text. */
export function lateness(todayIso: string, jobIso: string): { days: number; text: string } {
  const d = daysBetween(jobIso, todayIso);
  if (d > 0) return { days: d, text: `${d} ${d === 1 ? "day" : "days"} late` };
  if (d === 0) return { days: 0, text: "Due today" };
  return { days: 0, text: d === -1 ? "tomorrow" : `in ${-d} days` };
}

/** What the job is called on screen: "Has she given birth?" once the birth is overdue. */
export function reminderLabel(
  type: ReminderTypeValue,
  dueIso: string,
  animalType: AnimalTypeValue,
  todayIso: string,
): string {
  return isBirthOverdue(type, dueIso, animalType, todayIso) ? BIRTH_QUESTION.question : REMINDER_LABELS[type];
}

/**
 * The question asked when the job is marked done, if any. `afterCrossing`: a heat check that
 * comes from a crossing asks "Is she on heat again?".
 */
export function questionFor(type: ReminderTypeValue, birthOverdue: boolean, afterCrossing = false): ReminderQuestion | undefined {
  if (birthOverdue) return BIRTH_QUESTION;
  if (type === "HEAT_CHECK" && afterCrossing) return HEAT_AGAIN_QUESTION;
  return REMINDER_QUESTIONS[type];
}

/** The event an answer records, or null when it only marks the job done. */
export function eventForAnswer(type: ReminderTypeValue, answer: ReminderAnswer): EventTypeValue | null {
  if (type === "BIRTH_DUE" && answer === "YES") return "GAVE_BIRTH";
  if (type === "HEAT_CHECK" && answer === "YES") return "IN_HEAT";
  if (type === "PREGNANCY_CHECK" && answer === "YES") return "PREGNANCY_CONFIRMED";
  if (type === "PREGNANCY_CHECK" && answer === "NO") return "NOT_PREGNANT";
  return null;
}

export type ReminderTiming = {
  /** Days from heat (or service) to the next expected heat. null: no heat check. */
  heatCycleDays: number | null;
  /** Days from service to the pregnancy check. */
  pregnancyCheckDays: number;
  /** How many days after it was due a new pregnancy check is still worth creating. */
  pregnancyCheckUsefulDays: number;
  /** "Get ready for birth" is due this many days before the expected birth. */
  birthWarningDays: number;
};

/**
 * When each kind of animal gets its reminders.
 *
 * - Pigs, goats, cattle: heat cycle of about 21 days, pregnancy check at day 28.
 * - Sheep: heat cycle of about 17 days. Pregnancy check at day 34, two cycles after
 *   service: by then she has missed two heats, and a scan can confirm it.
 * - Rabbits: no heat cycle (does ovulate when mated), so no heat check. Pregnancy is
 *   only 31 days: feel her belly for kits at day 14, and put the nest box in 3 days
 *   before the birth (day 28).
 */
export const REMINDER_TIMING: Record<AnimalTypeValue, ReminderTiming> = {
  PIG: { heatCycleDays: 21, pregnancyCheckDays: 28, pregnancyCheckUsefulDays: 14, birthWarningDays: 7 },
  GOAT: { heatCycleDays: 21, pregnancyCheckDays: 28, pregnancyCheckUsefulDays: 14, birthWarningDays: 7 },
  SHEEP: { heatCycleDays: 17, pregnancyCheckDays: 34, pregnancyCheckUsefulDays: 14, birthWarningDays: 7 },
  CATTLE: { heatCycleDays: 21, pregnancyCheckDays: 28, pregnancyCheckUsefulDays: 14, birthWarningDays: 7 },
  RABBIT: { heatCycleDays: null, pregnancyCheckDays: 14, pregnancyCheckUsefulDays: 7, birthWarningDays: 3 },
};

/**
 * A new reminder is only created while it can still help. This stops a farmer who
 * records an old event from getting a pile of reminders that are long past.
 * Reminders that already exist are never removed for being late.
 * The birth reminder is always created: once the birth is overdue it becomes
 * "Has she given birth?", which still needs an answer however late it is.
 */
function usefulForDays(type: ReminderTypeValue, animalType: AnimalTypeValue): number {
  const t = REMINDER_TIMING[animalType];
  if (type === "HEAT_CHECK") return 3;
  if (type === "PREGNANCY_CHECK") return t.pregnancyCheckUsefulDays;
  return Infinity;
}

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
 * The latest event decides (days per kind of animal are in REMINDER_TIMING):
 *
 * - In heat: check for the next heat one cycle later (not for rabbits).
 * - Served: check for heat one cycle later (not for rabbits), check pregnancy,
 *   and get ready for birth a few days before the due date.
 * - Pregnancy confirmed: only the birth reminder from the service in this cycle.
 * - Not pregnant, gave birth, or no events: nothing.
 */
export function planReminders(events: EventForPlan[], animalType: AnimalTypeValue): PlannedReminder[] {
  const sorted = sortNewestFirst(events);
  const latest = sorted[0];
  if (!latest) return [];

  const timing = REMINDER_TIMING[animalType];

  if (latest.type === "IN_HEAT") {
    if (timing.heatCycleDays === null) return [];
    return [{ type: "HEAT_CHECK", dueDate: addDays(iso(latest.date), timing.heatCycleDays), sourceEventId: latest.id }];
  }

  const birthReminder = (service: EventForPlan): PlannedReminder => ({
    type: "BIRTH_DUE",
    dueDate: addDays(iso(service.date), GESTATION_DAYS[animalType] - timing.birthWarningDays),
    sourceEventId: service.id,
  });

  if (latest.type === "SERVED") {
    const served = iso(latest.date);
    const plan: PlannedReminder[] = [];
    if (timing.heatCycleDays !== null) {
      plan.push({ type: "HEAT_CHECK", dueDate: addDays(served, timing.heatCycleDays), sourceEventId: latest.id });
    }
    plan.push(
      { type: "PREGNANCY_CHECK", dueDate: addDays(served, timing.pregnancyCheckDays), sourceEventId: latest.id },
      birthReminder(latest),
    );
    return plan;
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
export function stillUseful(
  r: Pick<PlannedReminder, "type" | "dueDate">,
  todayIso: string,
  animalType: AnimalTypeValue,
): boolean {
  return daysBetween(r.dueDate, todayIso) <= usefulForDays(r.type, animalType);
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
  animalType: AnimalTypeValue,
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

  const create = plan.filter((p) => !kept.has(key(p)) && stillUseful(p, todayIso, animalType));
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
export function birthDateFor(reminderDueIso: string, animalType: AnimalTypeValue): string {
  return addDays(reminderDueIso, REMINDER_TIMING[animalType].birthWarningDays);
}
