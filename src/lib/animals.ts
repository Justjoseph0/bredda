// Plain helpers shared by server code and forms. No server-only imports here.

// The order here is the order on screens (form tiles, list groups).
export const ANIMAL_TYPES = ["PIG", "GOAT", "SHEEP", "CATTLE", "RABBIT"] as const;
export type AnimalTypeValue = (typeof ANIMAL_TYPES)[number];

export const SEXES = ["MALE", "FEMALE"] as const;
export type SexValue = (typeof SEXES)[number];

export const TYPE_LABELS: Record<AnimalTypeValue, { one: string; many: string }> = {
  PIG: { one: "Pig", many: "Pigs" },
  GOAT: { one: "Goat", many: "Goats" },
  SHEEP: { one: "Sheep", many: "Sheep" },
  CATTLE: { one: "Cattle", many: "Cattle" },
  RABBIT: { one: "Rabbit", many: "Rabbits" },
};

export const SEX_LABELS: Record<SexValue, string> = {
  MALE: "Male",
  FEMALE: "Female",
};

/** Today's date in Nigeria as YYYY-MM-DD. Servers run on UTC, farmers live on WAT. */
export function todayInNigeria(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function parseIsoDate(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}

/** Whole months between a date of birth and today. */
export function ageInMonths(dateOfBirth: Date, todayIso = todayInNigeria()): number {
  const t = parseIsoDate(todayIso);
  const y = dateOfBirth.getUTCFullYear();
  const m = dateOfBirth.getUTCMonth() + 1;
  const d = dateOfBirth.getUTCDate();
  let months = (t.y - y) * 12 + (t.m - m);
  if (t.d < d) months -= 1;
  return Math.max(0, months);
}

/** "2 years 3 months", "5 months", "Under 1 month". */
export function formatAge(dateOfBirth: Date, estimated: boolean): string {
  const total = ageInMonths(dateOfBirth);
  const years = Math.floor(total / 12);
  const months = total % 12;
  const parts: string[] = [];
  if (years) parts.push(`${years} ${years === 1 ? "year" : "years"}`);
  if (months) parts.push(`${months} ${months === 1 ? "month" : "months"}`);
  const text = parts.length ? parts.join(" ") : "Under 1 month";
  return estimated && parts.length ? `About ${text}` : text;
}

/** Works out an approximate date of birth from an age, counting back from today. */
export function dobFromAge(years: number, months: number, todayIso = todayInNigeria()): string {
  const t = parseIsoDate(todayIso);
  const totalMonths = t.y * 12 + (t.m - 1) - (years * 12 + months);
  const y = Math.floor(totalMonths / 12);
  const m = (totalMonths % 12) + 1;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const d = Math.min(t.d, lastDay);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Date stored in Postgres (UTC midnight) -> YYYY-MM-DD for <input type="date">. */
export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** "Mama Pig", or "Tag P01" when the animal has no name. */
export function animalLabel(a: { name: string | null; tagNumber: string | null }): string {
  return a.name ?? `Tag ${a.tagNumber}`;
}
