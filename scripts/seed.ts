// Fills the database with a test farmer and realistic animals, events and reminders.
//   npm run seed
//
// Log in with phone 08000000000 and PIN 1234.
// Running it again deletes only this test farmer (and their animals, events and
// reminders) and creates them fresh. Other users are never touched.
// The test farmer gets no reminder SMS unless you run it as SEED_SMS=1 npm run seed.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { dobFromAge, todayInNigeria, type AnimalTypeValue, type SexValue } from "../src/lib/animals";
import { addDays, computeStatus, type EventTypeValue } from "../src/lib/breeding";
import { normalizeNigerianPhone } from "../src/lib/phone";
import { hashPin } from "../src/lib/pin-hash";
import { syncReminders } from "../src/lib/reminder-sync";
import { type ReminderTypeValue } from "../src/lib/reminders";
import { isLive } from "./db-target";

const TEST_PHONE = "08000000000";
const TEST_PIN = "1234";

/** A step in a female's life, `day` is days relative to today (negative = in the past). */
type Step =
  | { day: number; event: EventTypeValue; sire?: string }
  /** The farmer tapped Done on a pending reminder of this type. */
  | { day: number; done: ReminderTypeValue };

type SeedAnimal = {
  name: string | null;
  tag: string;
  type: AnimalTypeValue;
  sex: SexValue;
  /** Age in [years, months] (estimated), or an exact date of birth `dobDaysAgo` days ago. */
  age?: [number, number];
  dobDaysAgo?: number;
  steps?: Step[];
  /** What the status should be once seeded, checked at the end. */
  expect?: string;
};

const ANIMALS: SeedAnimal[] = [
  // Pigs: 114-day gestation
  { name: "Duke", tag: "P-B01", type: "PIG", sex: "MALE", age: [3, 0] },
  { name: "Samson", tag: "P-B02", type: "PIG", sex: "MALE", age: [1, 8] },
  {
    // Served exactly 21 days ago: "Check for heat" is due today.
    name: "Rosie", tag: "P-101", type: "PIG", sex: "FEMALE", age: [2, 2],
    steps: [{ day: -22, event: "IN_HEAT" }, { day: -21, event: "SERVED", sire: "Duke" }],
    expect: "SERVED",
  },
  {
    // Due in 4 days: "Due soon", and the birth reminder is 3 days late.
    name: "Mama Ngozi", tag: "P-102", type: "PIG", sex: "FEMALE", age: [3, 6],
    steps: [{ day: -110, event: "SERVED", sire: "Duke" }, { day: -82, event: "PREGNANCY_CONFIRMED" }],
    expect: "DUE_SOON",
  },
  {
    // In heat 25 days ago and not served: the heat check is 4 days late.
    name: "Bisi", tag: "P-103", type: "PIG", sex: "FEMALE", age: [1, 4],
    steps: [{ day: -25, event: "IN_HEAT" }],
    expect: "OPEN",
  },
  {
    // A full cycle ending in birth: open again, no pending reminders.
    name: "Queenie", tag: "P-104", type: "PIG", sex: "FEMALE", age: [4, 0],
    steps: [
      { day: -131, event: "SERVED", sire: "Samson" },
      { day: -103, event: "PREGNANCY_CONFIRMED" },
      { day: -24, done: "BIRTH_DUE" },
      { day: -17, event: "GAVE_BIRTH" },
    ],
    expect: "OPEN",
  },
  { name: null, tag: "P-105", type: "PIG", sex: "FEMALE", age: [0, 8], expect: "OPEN" },

  // Goats: 150-day gestation
  { name: "Billy", tag: "G-B01", type: "GOAT", sex: "MALE", age: [2, 6] },
  {
    // Due date was 5 days ago and no birth recorded yet: past due.
    name: "Nanny", tag: "G-201", type: "GOAT", sex: "FEMALE", age: [3, 0],
    steps: [{ day: -155, event: "SERVED", sire: "Billy" }, { day: -125, event: "PREGNANCY_CONFIRMED" }],
    expect: "DUE_SOON",
  },
  {
    // Served 10 days ago.
    name: "Amaka", tag: "G-202", type: "GOAT", sex: "FEMALE", age: [1, 10],
    steps: [{ day: -10, event: "SERVED", sire: "Billy" }],
    expect: "SERVED",
  },
  {
    // Service did not take.
    name: null, tag: "G-203", type: "GOAT", sex: "FEMALE", age: [2, 0],
    steps: [{ day: -50, event: "SERVED" }, { day: -20, event: "NOT_PREGNANT" }],
    expect: "OPEN",
  },
  { name: "Junior", tag: "G-204", type: "GOAT", sex: "MALE", dobDaysAgo: 120 },

  // Cattle: 283-day gestation
  { name: "Oba", tag: "C-B01", type: "CATTLE", sex: "MALE", age: [5, 0] },
  {
    // Confirmed pregnant, birth months away.
    name: "Daisy", tag: "C-301", type: "CATTLE", sex: "FEMALE", age: [4, 3],
    steps: [{ day: -90, event: "SERVED", sire: "Oba" }, { day: -45, event: "PREGNANCY_CONFIRMED" }],
    expect: "PREGNANT",
  },
  {
    // Served 30 days ago. Heat check was done; the pregnancy check is 2 days late.
    name: "Bunmi", tag: "C-302", type: "CATTLE", sex: "FEMALE", age: [3, 0],
    steps: [{ day: -30, event: "SERVED", sire: "Oba" }, { day: -9, done: "HEAT_CHECK" }],
    expect: "SERVED",
  },
  { name: null, tag: "C-303", type: "CATTLE", sex: "FEMALE", dobDaysAgo: 400, expect: "OPEN" },

  // Sheep: 150-day gestation, 17-day heat cycle, pregnancy check on day 34
  { name: "Bello", tag: "S-B01", type: "SHEEP", sex: "MALE", age: [2, 0] },
  {
    // Served 20 days ago: the heat check (day 17) is 3 days late, pregnancy check on day 34.
    name: "Kemi", tag: "S-401", type: "SHEEP", sex: "FEMALE", age: [1, 8],
    steps: [{ day: -20, event: "SERVED", sire: "Bello" }],
    expect: "SERVED",
  },
  {
    // Confirmed pregnant, birth in about three months.
    name: "Lola", tag: "S-402", type: "SHEEP", sex: "FEMALE", age: [3, 0],
    steps: [{ day: -60, event: "SERVED", sire: "Bello" }, { day: -26, event: "PREGNANCY_CONFIRMED" }],
    expect: "PREGNANT",
  },

  // Rabbits: 31-day gestation, no heat check, pregnancy check on day 14, nest box on day 28
  { name: "Bobo", tag: "R-B01", type: "RABBIT", sex: "MALE", age: [1, 0] },
  {
    // Served 12 days ago: feel for kits in 2 days.
    name: "Snowy", tag: "R-501", type: "RABBIT", sex: "FEMALE", age: [0, 10],
    steps: [{ day: -12, event: "SERVED", sire: "Bobo" }],
    expect: "SERVED",
  },
  {
    // Kits due in 4 days: "Due soon", nest box reminder tomorrow.
    name: "Coco", tag: "R-502", type: "RABBIT", sex: "FEMALE", age: [1, 2],
    steps: [{ day: -27, event: "SERVED", sire: "Bobo" }, { day: -13, event: "PREGNANCY_CONFIRMED" }],
    expect: "DUE_SOON",
  },
  { name: null, tag: "R-503", type: "RABBIT", sex: "FEMALE", age: [0, 7], expect: "OPEN" },
];

function refuseInProduction() {
  const prod = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production";
  if (prod && process.env.SEED_ALLOW_PRODUCTION !== "1") {
    throw new Error(
      "Refusing to seed a production database: the test farmer has a well-known PIN. " +
        "Set SEED_ALLOW_PRODUCTION=1 if you really mean it.",
    );
  }
}

function dbHost(): string {
  try {
    return new URL(process.env.DATABASE_URL ?? "").host || "(unknown)";
  } catch {
    return "(unknown)";
  }
}

const isoDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

async function main() {
  // Never on the live database: it would replace the test farmer there.
  if (process.env.BREDDA_DB_TARGET === "live" || isLive(process.env.DATABASE_URL)) {
    console.error("Refusing to seed: DATABASE_URL is the live database. The seed is for dev only.");
    process.exit(1);
  }
  refuseInProduction();
  const phone = normalizeNigerianPhone(TEST_PHONE);
  if (!phone) throw new Error("Test phone number is not valid.");

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  const today = todayInNigeria();

  try {
    console.log(`Seeding ${dbHost()} for ${TEST_PHONE} (today in Nigeria: ${today})`);

    // Deleting the user cascades to their sessions, animals, events and reminders.
    const removed = await prisma.user.deleteMany({ where: { phone } });
    if (removed.count) console.log("Removed the previous test farmer and their data.");

    const user = await prisma.user.create({
      data: {
        phone,
        pinHash: await hashPin(TEST_PIN),
        // 08000000000 may belong to a real person, so no reminder SMS unless you ask for it
        // (SEED_SMS=1), for example to watch the daily job print messages locally.
        reminderSmsEnabled: process.env.SEED_SMS === "1",
      },
      select: { id: true },
    });

    const ids = new Map<string, string>();
    for (const a of ANIMALS) {
      const estimated = Boolean(a.age);
      const dob = a.age ? dobFromAge(a.age[0], a.age[1], today) : addDays(today, -(a.dobDaysAgo ?? 0));
      const created = await prisma.animal.create({
        data: {
          userId: user.id,
          name: a.name,
          tagNumber: a.tag,
          type: a.type,
          sex: a.sex,
          dateOfBirth: isoDate(dob),
          dobIsEstimated: estimated,
        },
        select: { id: true },
      });
      ids.set(a.name ?? a.tag, created.id);
    }

    // Replay each female's steps in date order. After every event, reminders are synced
    // as of that day, exactly as if the farmer had used the app on the day it happened.
    for (const a of ANIMALS) {
      const animalId = ids.get(a.name ?? a.tag)!;
      const steps = [...(a.steps ?? [])].sort((x, y) => x.day - y.day);
      for (const step of steps) {
        const dayIso = addDays(today, step.day);
        if ("event" in step) {
          const sireId = step.sire ? ids.get(step.sire) : null;
          if (step.sire && !sireId) throw new Error(`Unknown male ${step.sire}`);
          await prisma.$transaction(async (tx) => {
            await tx.breedingEvent.create({
              data: { animalId, type: step.event, date: isoDate(dayIso), sireId, source: "MANUAL" },
            });
            await syncReminders(tx, animalId, dayIso);
          });
        } else {
          const done = await prisma.reminder.updateMany({
            where: { animalId, type: step.done, status: "PENDING" },
            data: { status: "DONE", completedAt: new Date(`${dayIso}T09:00:00+01:00`) },
          });
          if (done.count === 0) throw new Error(`${a.name ?? a.tag}: no pending ${step.done} to mark done`);
        }
      }
    }

    // Check the result: every female should have the status the scenario promises.
    const females = await prisma.animal.findMany({
      where: { userId: user.id, sex: "FEMALE" },
      select: {
        name: true,
        tagNumber: true,
        type: true,
        breedingEvents: { select: { type: true, date: true, createdAt: true } },
      },
    });
    const rows = females.map((f) => {
      const label = f.name ?? f.tagNumber ?? "";
      const s = computeStatus(f.breedingEvents, f.type, today);
      const expected = ANIMALS.find((a) => (a.name ?? a.tag) === label)?.expect;
      return { animal: label, kind: f.type, status: s.status, due: s.dueDate ?? "", ok: s.status === expected };
    });
    console.table(rows);

    const dueToday = await prisma.reminder.findMany({
      where: { animal: { userId: user.id }, status: "PENDING", dueDate: { lte: isoDate(today) } },
      orderBy: { dueDate: "asc" },
      select: { type: true, dueDate: true, animal: { select: { name: true, tagNumber: true } } },
    });
    console.log("On the Today screen:");
    console.table(
      dueToday.map((r) => ({
        animal: r.animal.name ?? r.animal.tagNumber,
        reminder: r.type,
        due: r.dueDate.toISOString().slice(0, 10),
      })),
    );

    if (rows.some((r) => !r.ok)) throw new Error("Some animals did not end up with the expected status.");
    console.log(`Done. Log in with ${TEST_PHONE} and PIN ${TEST_PIN}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
