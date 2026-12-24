// Deletes one farmer's account and everything in it, found by phone number or Google email.
//   npm run account:delete -- 0803 123 4567              (dev database, DATABASE_URL)
//   npm run account:delete -- farmer@gmail.com
//   npm run account:delete:live -- 0803 123 4567         (live database, asks you to type "live" first)
// Shows what will be deleted, then asks you to type "delete". Also deletes the SMS records, codes
// and try counters for the account's phone number, even ones saved before the account existed.
// With a phone number that has no account, offers to delete just those.
import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { normalizeNigerianPhone } from "../src/lib/phone";
import { hostOf, isLive } from "./db-target";

const LIVE = process.env.BREDDA_DB_TARGET === "live";

function stop(message: string): never {
  console.log(message);
  process.exit(1);
}

async function main() {
  const raw = process.argv.slice(2).join(" ").trim();
  if (!raw) stop("Usage: npm run account:delete -- 0803 123 4567   (or a Google email)");
  if (!LIVE && isLive(process.env.DATABASE_URL)) stop("DATABASE_URL is the live database. Use npm run account:delete:live instead.");

  const byEmail = raw.includes("@");
  const email = byEmail ? raw.toLowerCase() : null;
  const givenPhone = byEmail ? null : normalizeNigerianPhone(raw);
  if (!byEmail && !givenPhone) stop(`"${raw}" is not a Nigerian mobile number or an email.`);

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const users = await prisma.user.findMany({
      where: byEmail ? { googleEmail: email } : { phone: givenPhone },
      select: { id: true, phone: true, googleEmail: true, createdAt: true },
    });
    if (users.length > 1) stop(`${users.length} accounts use ${email}. Delete them by phone number instead, or one at a time by hand.`);
    const user = users[0] ?? null;
    if (!user && byEmail) stop(`No account uses ${email} on ${hostOf(process.env.DATABASE_URL)}.`);
    const phone = user?.phone ?? givenPhone;

    // What goes: the account (its animals, breeding records, reminders, logins, phones for reminders
    // and Google sign-ins go with it), and everything saved for its phone number.
    const mine = user ? { userId: user.id } : { userId: "-" };
    const byPhone = phone ? { phone } : { phone: "-" };
    const counts = {
      animals: await prisma.animal.count({ where: mine }),
      breedingRecords: await prisma.breedingEvent.count({ where: { animal: mine } }),
      reminders: await prisma.reminder.count({ where: { animal: mine } }),
      logins: await prisma.session.count({ where: mine }),
      phonesForReminders: await prisma.pushSubscription.count({ where: mine }),
      phoneReminderRecords: await prisma.pushSend.count({ where: mine }),
      phoneReminderDeliveries: await prisma.pushDelivery.count({ where: mine }),
      smsRecords: await prisma.smsLog.count({ where: { OR: [mine, byPhone] } }),
      codeRequests: (await prisma.phoneVerification.count({ where: { OR: [mine, byPhone] } }))
        + (await prisma.pinResetCode.count({ where: mine }))
        + (await prisma.signupCode.count({ where: byPhone })),
      tryCounters: phone ? await prisma.rateLimit.count({ where: { key: { endsWith: `:${phone}` } } }) : 0,
    };

    console.log(`Database:      ${LIVE ? "LIVE " : "dev "}${hostOf(process.env.DATABASE_URL)}`);
    if (user) {
      console.log(`Account:       ${user.phone ?? "(no phone number)"}${user.googleEmail ? `, Google ${user.googleEmail}` : ""}`);
      console.log(`Joined:        ${user.createdAt.toISOString().slice(0, 10)}`);
    } else {
      console.log(`Account:       none for ${phone}; only what is saved for that number`);
    }
    const rows: [string, number][] = [
      ["Animals", counts.animals],
      ["Breeding records", counts.breedingRecords],
      ["Reminders", counts.reminders],
      ["Logged in on", counts.logins],
      ["Phones for reminders", counts.phonesForReminders],
      ["Phone reminder records", counts.phoneReminderRecords],
      [`SMS records${phone ? ` (incl. all to ${phone})` : ""}`, counts.smsRecords],
      ["Code requests", counts.codeRequests],
      ["Try counters", counts.tryCounters],
    ];
    for (const [label, n] of rows) console.log(`  ${label.padEnd(36)} ${n}`);
    if (!user && Object.values(counts).every((n) => n === 0)) {
      console.log("\nNothing is saved for this number. Nothing to delete.");
      return;
    }

    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question(`\nThis cannot be undone. Type "delete" to delete all of this: `)).trim();
    rl.close();
    if (answer !== "delete") {
      console.log("You did not type delete. Nothing was deleted.");
      return;
    }

    const deleted = await prisma.$transaction(async (tx) => {
      const sms = (await tx.smsLog.deleteMany({ where: { OR: [mine, byPhone] } })).count;
      await tx.phoneVerification.deleteMany({ where: { OR: [mine, byPhone] } });
      await tx.signupCode.deleteMany({ where: byPhone });
      if (phone) await tx.rateLimit.deleteMany({ where: { key: { endsWith: `:${phone}` } } });
      // Everything else belongs to the account and goes with it (onDelete: Cascade).
      if (user) await tx.user.delete({ where: { id: user.id } });
      return sms;
    });
    console.log(`\nDone. ${user ? "The account and everything in it are deleted" : "Deleted what was saved for that number"} (${deleted} SMS records).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
