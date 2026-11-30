// Creates reminders for breeding events recorded before reminders existed.
// Safe to run more than once: it only fixes what is missing or out of date.
//   npm run reminders:backfill
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { syncReminders } from "../src/lib/reminder-sync";

async function main() {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const animals = await prisma.animal.findMany({
      where: { OR: [{ breedingEvents: { some: {} } }, { reminders: { some: { status: "PENDING" } } }] },
      select: { id: true },
    });
    for (const a of animals) {
      await prisma.$transaction((tx) => syncReminders(tx, a.id));
    }
    const pending = await prisma.reminder.count({ where: { status: "PENDING" } });
    console.log(`Checked ${animals.length} animals. ${pending} pending reminders.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
