// What the phone reminders say, and which jobs they count. Pure, relative imports only, so the
// daily jobs, the Today screen and scripts all agree on it.
import { TYPE_LABELS, type AnimalTypeValue } from "./animals";
import { addDays, computeStatus, daysBetween, type EventForStatus } from "./breeding";
import { asksAboutBirth, birthDateFor, isBirthOverdue, jobDate, type ReminderTypeValue } from "./reminders";

/** A job more than this many days late is left out of the daily messages; Sunday still counts it. */
export const DAILY_LATE_LIMIT_DAYS = 7;

export type PushSlotValue = "MORNING" | "EVENING";
/** The birth alarm's three daily messages: 7am, about 1pm, 6pm. */
export type BirthAlarmSlotValue = "BIRTH_MORNING" | "BIRTH_MIDDAY" | "BIRTH_EVENING";

export type PushMessage = {
  title: string;
  body: string;
  /** Where tapping it goes: the animal's page when it is about one animal, else Today. */
  url: string;
  reminderIds: string[];
};

export type JobAnimal = {
  id: string;
  name: string | null;
  tagNumber: string | null;
  type: AnimalTypeValue;
  /** Her latest events, to tell whether her cycle is still open (as on Today). */
  breedingEvents: EventForStatus[];
};

/** A reminder as loaded for Today or for the daily messages. */
export type JobReminder = {
  id: string;
  type: ReminderTypeValue;
  dueDate: Date;
  status: string;
  snoozedUntil: Date | null;
  resultEventId: string | null;
  animal: JobAnimal;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Whether a reminder due today or earlier is a job still waiting ("open"), put off until a
 * later day with "Not yet" ("snoozed"), or neither. The same rule as the Today screen.
 */
export function jobState(r: JobReminder, todayIso: string): "open" | "snoozed" | "closed" {
  const asking = asksAboutBirth(
    { type: r.type, status: r.status, dueDate: iso(r.dueDate), resultEventId: r.resultEventId },
    computeStatus(r.animal.breedingEvents, r.animal.type, todayIso),
    r.animal.type,
    todayIso,
  );
  if (r.status !== "PENDING" && !asking) return "closed";
  if (r.snoozedUntil !== null && iso(r.snoozedUntil) > todayIso) return "snoozed";
  return "open";
}

/** The name the farmer saved, or the kind and tag ("Pig 014"). Never a made-up name. */
export function animalName(a: { name: string | null; tagNumber: string | null; type: AnimalTypeValue }): string {
  const name = a.name?.trim();
  if (name) return name;
  return `${TYPE_LABELS[a.type].one} ${a.tagNumber?.trim() ?? ""}`.trim();
}

/** askingAgain: answered "Not yet" or "Not sure" and now asked again; it is never left out as too late. */
type Job = { id: string; type: ReminderTypeValue; dueIso: string; jobIso: string; askingAgain: boolean; animal: JobAnimal };

function toJob(
  r: { id: string; type: ReminderTypeValue; dueDate: Date; snoozedUntil?: Date | null; animal: JobAnimal },
  todayIso: string,
): Job {
  const dueIso = iso(r.dueDate);
  // A pregnancy check answered "Not sure" counts from the day it is asked again (never "late").
  const jobIso = jobDate(r.type, dueIso, r.animal.type, todayIso, r.snoozedUntil ? iso(r.snoozedUntil) : null);
  return { id: r.id, type: r.type, dueIso, jobIso, askingAgain: !!r.snoozedUntil, animal: r.animal };
}

/** "Check Rosie for heat today" (full) or "check Rosie for heat" (inside the Sunday summary). */
function whatToDo(job: Job, todayIso: string, form: "full" | "short"): string {
  const name = animalName(job.animal);
  // A check that is late says so: "Test pig's heat check is 4 days late" (not "today").
  const late = job.type !== "BIRTH_DUE" ? daysBetween(job.jobIso, todayIso) : 0;
  if (late > 0) {
    const check = job.type === "HEAT_CHECK" ? "heat check" : "pregnancy check";
    const days = `${late} ${late === 1 ? "day" : "days"} late`;
    return form === "full" ? `${name}'s ${check} is ${days}` : `${name}'s ${check}, ${days}`;
  }
  let text: string;
  if (job.type === "HEAT_CHECK") text = form === "full" ? `Check ${name} for heat today` : `check ${name} for heat`;
  else if (job.type === "PREGNANCY_CHECK") text = form === "full" ? `Check if ${name} is pregnant today` : `check if ${name} is pregnant`;
  else if (isBirthOverdue(job.type, job.dueIso, job.animal.type, todayIso)) {
    text = form === "full" ? `Has ${name} given birth?` : `see if ${name} has given birth`;
  } else {
    const days = daysBetween(todayIso, birthDateFor(job.dueIso, job.animal.type));
    const when = days > 1 ? `in ${days} days` : days === 1 ? "tomorrow" : "today";
    text = form === "full" ? `Get ready, ${name} is due ${when}` : `get ready, ${name} is due ${when}`;
  }
  return text;
}

const birthAsked = (job: Job, todayIso: string) => isBirthOverdue(job.type, job.dueIso, job.animal.type, todayIso);

/** Most important first: a birth that may have happened, getting ready for a birth, a pregnancy check, a heat check. */
function importance(job: Job, todayIso: string): number {
  if (birthAsked(job, todayIso)) return 0;
  return job.type === "BIRTH_DUE" ? 1 : job.type === "PREGNANCY_CHECK" ? 2 : 3;
}

/** The 6pm question for one job: "Did you check Rosie for heat today?" */
function eveningQuestion(job: Job, todayIso: string): string {
  const name = animalName(job.animal);
  if (job.type === "HEAT_CHECK") return `Did you check ${name} for heat today?`;
  if (job.type === "PREGNANCY_CHECK") return `Did you check if ${name} is pregnant?`;
  if (birthAsked(job, todayIso)) return `Has ${name} given birth?`;
  return `Is everything ready for ${name} to give birth?`;
}

function urlFor(jobs: { animal: { id: string } }[]): string {
  const animals = new Set(jobs.map((j) => j.animal.id));
  return animals.size === 1 ? `/animals/${[...animals][0]}` : "/today";
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export type FarmerJobs = {
  /** Reminders due today or earlier that are not done (as loaded; snoozed and closed ones are skipped here). */
  dueOrLate: JobReminder[];
  /** Pending reminders due in the next 6 days (for the Sunday summary). */
  comingUp: { id: string; type: ReminderTypeValue; dueDate: Date; animal: JobAnimal }[];
};

/**
 * The message for one farmer in one slot, or null when there is nothing to send.
 *
 * Morning: jobs due today or late (up to 7 days late). Sunday morning: a summary of the week,
 * with that day's jobs, and any job more than 7 days late. Evening: only jobs due today that
 * are still not answered.
 */
export function buildPushMessage(
  slot: PushSlotValue,
  todayIso: string,
  jobs: FarmerJobs,
  /** Jobs the birth alarm already covers today: left out here, so the farmer is not told twice. */
  { leaveOut = new Set<string>() }: { leaveOut?: Set<string> } = {},
): PushMessage | null {
  const open = jobs.dueOrLate
    .filter((r) => jobState(r, todayIso) === "open" && !leaveOut.has(r.id))
    .map((r) => toJob(r, todayIso));
  const daysLate = (j: Job) => daysBetween(j.jobIso, todayIso);
  // "Not yet" on "Has she given birth?" asks again every day until answered, however late the birth.
  const daily = open.filter((j) => j.askingAgain || daysLate(j) <= DAILY_LATE_LIMIT_DAYS);
  const tooLate = open.filter((j) => !j.askingAgain && daysLate(j) > DAILY_LATE_LIMIT_DAYS);
  const title = "Bredda";

  if (slot === "EVENING") {
    // Jobs due today, and "Has she given birth?" on the day it is first asked or asked again after "Not yet".
    const waiting = daily
      .filter((j) => j.jobIso === todayIso || (birthAsked(j, todayIso) && (j.askingAgain || daysLate(j) === 1)))
      .sort((a, b) => importance(a, todayIso) - importance(b, todayIso));
    if (waiting.length === 0) return null;
    const more = waiting.length - 1;
    const body = more === 0 ? eveningQuestion(waiting[0], todayIso) : `${eveningQuestion(waiting[0], todayIso)} ${plural(more, "more job", "more jobs")} waiting.`;
    return { title, body, url: urlFor(waiting), reminderIds: waiting.map((j) => j.id) };
  }

  if (!isSunday(todayIso)) {
    if (daily.length === 0) return null;
    const body = daily.length === 1 ? whatToDo(daily[0], todayIso, "full") : `You have ${daily.length} jobs today`;
    return { title, body, url: urlFor(daily), reminderIds: daily.map((j) => j.id) };
  }

  // Sunday morning
  const lastDay = addDays(todayIso, 6);
  const week = jobs.comingUp
    .map((r) => toJob(r, todayIso))
    .filter((j) => j.dueIso > todayIso && j.dueIso <= lastDay);
  const thisWeek = daily.length + week.length;
  if (thisWeek === 0 && tooLate.length === 0) return null;

  const parts: string[] = [];
  if (thisWeek > 0) parts.push(`This week: ${plural(thisWeek, "job", "jobs")}.`);
  if (daily.length === 1) parts.push(`Today: ${whatToDo(daily[0], todayIso, "short")}.`);
  else if (daily.length > 1) parts.push(`Today: ${daily.length} jobs.`);
  if (tooLate.length > 0) {
    parts.push(tooLate.length === 1 ? "1 late job is still waiting." : `${tooLate.length} late jobs are still waiting.`);
  }
  const all = [...daily, ...week, ...tooLate];
  return { title, body: parts.join(" "), url: urlFor(all), reminderIds: all.map((j) => j.id) };
}

/** Sunday in Nigeria, from today's date there. */
export function isSunday(todayIso: string): boolean {
  return new Date(`${todayIso}T12:00:00Z`).getUTCDay() === 0;
}

// ---- Birth alarm --------------------------------------------------------------------------------

/**
 * The birth jobs the alarm rings for today: "Get ready for birth" on its own day (until marked
 * done), and "Has she given birth?" from the birth date on, every day until Yes, or until "Not yet"
 * for that day. Other days and other jobs stay with the ordinary 7am and 6pm messages.
 */
export function birthAlarmJobs(todayIso: string, dueOrLate: JobReminder[]): JobReminder[] {
  return dueOrLate.filter((r) => {
    if (r.type !== "BIRTH_DUE" || jobState(r, todayIso) !== "open") return false;
    const dueIso = iso(r.dueDate);
    return dueIso === todayIso || isBirthOverdue(r.type, dueIso, r.animal.type, todayIso);
  });
}

/** "URGENT: Has Joy given birth?", most urgent first; with more, "2 more births need you." */
export function buildBirthAlarm(todayIso: string, dueOrLate: JobReminder[]): PushMessage | null {
  const jobs = birthAlarmJobs(todayIso, dueOrLate)
    .map((r) => toJob(r, todayIso))
    // Births that may have happened first (the latest first), then getting ready.
    .sort((a, b) => Number(birthAsked(b, todayIso)) - Number(birthAsked(a, todayIso)) || a.jobIso.localeCompare(b.jobIso));
  if (jobs.length === 0) return null;
  const first = jobs[0];
  const name = animalName(first.animal);
  let text: string;
  if (birthAsked(first, todayIso)) text = `Has ${name} given birth?`;
  else {
    const days = daysBetween(todayIso, birthDateFor(first.dueIso, first.animal.type));
    text = `Get ready, ${name} is due ${days > 1 ? `in ${days} days` : days === 1 ? "tomorrow" : "today"}`;
  }
  const more = jobs.length - 1;
  const body = `URGENT: ${text}${more ? ` ${plural(more, "more birth needs", "more births need")} you.` : ""}`;
  return { title: "Bredda", body, url: urlFor(jobs), reminderIds: jobs.map((j) => j.id) };
}
