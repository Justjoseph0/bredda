// Pure breeding rules shared by server code and screens. No server-only imports,
// and relative imports only, so this file can be tested on its own.
import { type AnimalTypeValue } from "./animals";

export const EVENT_TYPES = [
  "IN_HEAT",
  "SERVED",
  "PREGNANCY_CONFIRMED",
  "NOT_PREGNANT",
  "GAVE_BIRTH",
] as const;
export type EventTypeValue = (typeof EVENT_TYPES)[number];

export const EVENT_LABELS: Record<EventTypeValue, string> = {
  IN_HEAT: "In heat",
  SERVED: "Crossed",
  PREGNANCY_CONFIRMED: "Pregnancy confirmed",
  NOT_PREGNANT: "Not pregnant",
  GAVE_BIRTH: "Gave birth",
};

/** Days from service to birth. */
export const GESTATION_DAYS: Record<AnimalTypeValue, number> = {
  PIG: 114,
  GOAT: 150,
  SHEEP: 150,
  CATTLE: 283,
  RABBIT: 31,
};

export const DUE_SOON_DAYS = 7;

export type BreedingStatus = "OPEN" | "SERVED" | "PREGNANT" | "DUE_SOON";

export const STATUS_LABELS: Record<BreedingStatus, string> = {
  // Farmers never see "Open": she is simply not crossed yet.
  OPEN: "Not crossed",
  SERVED: "Crossed",
  PREGNANT: "Pregnant",
  DUE_SOON: "Due soon",
};

export type EventForStatus = { type: EventTypeValue; date: Date; createdAt: Date };

export type StatusResult = {
  status: BreedingStatus;
  /** YYYY-MM-DD, only when served or pregnant and we know the service date. */
  dueDate: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function isoToUtc(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

export function addDays(iso: string, days: number): string {
  return new Date(isoToUtc(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `fromIso` to `toIso`. Negative if `toIso` is earlier. */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((isoToUtc(toIso) - isoToUtc(fromIso)) / DAY_MS);
}

/** Newest first. Events on the same day are ordered by when they were entered. */
export function sortNewestFirst<T extends { date: Date; createdAt: Date }>(events: T[]): T[] {
  return [...events].sort(
    (a, b) => b.date.getTime() - a.date.getTime() || b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

/**
 * Works out a female's status from her events.
 *
 * - Latest event "Served": SERVED, due date counted from that service.
 * - Latest event "Pregnancy confirmed": PREGNANT, due date counted from the most
 *   recent service before it in the same cycle (if there is one).
 * - Latest event "In heat", "Not pregnant", "Gave birth", or no events: OPEN.
 * - SERVED or PREGNANT becomes DUE_SOON from 7 days before the due date onwards,
 *   including when the due date has passed and no birth is recorded yet.
 */
export function computeStatus(
  events: EventForStatus[],
  animalType: AnimalTypeValue,
  todayIso: string,
): StatusResult {
  const sorted = sortNewestFirst(events);
  const latest = sorted[0];
  if (!latest || (latest.type !== "SERVED" && latest.type !== "PREGNANCY_CONFIRMED")) {
    return { status: "OPEN", dueDate: null };
  }

  // Find the service that started this cycle: walk back until a cycle-ending event.
  let service: EventForStatus | undefined;
  for (const e of sorted) {
    if (e.type === "SERVED") {
      service = e;
      break;
    }
    if (e.type === "GAVE_BIRTH" || e.type === "NOT_PREGNANT" || e.type === "IN_HEAT") break;
  }

  const base: BreedingStatus = latest.type === "SERVED" ? "SERVED" : "PREGNANT";
  if (!service) return { status: base, dueDate: null };

  const dueDate = addDays(service.date.toISOString().slice(0, 10), GESTATION_DAYS[animalType]);
  const status = daysBetween(todayIso, dueDate) <= DUE_SOON_DAYS ? "DUE_SOON" : base;
  return { status, dueDate };
}

/** "in 12 days", "tomorrow", "today", "3 days ago" */
export function relativeDays(todayIso: string, iso: string): string {
  const d = daysBetween(todayIso, iso);
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  if (d === -1) return "yesterday";
  return d > 0 ? `in ${d} days` : `${-d} days ago`;
}

/** 2027-03-12 -> "12 Mar 2027" */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}
