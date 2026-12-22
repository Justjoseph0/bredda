// Gives a farmer a new temporary PIN, for when they cannot get an SMS code.
//   npm run pin:reset -- 0803 123 4567        (dev database, DATABASE_URL)
//   npm run pin:reset:live -- 0803 123 4567   (live database, asks you to type "live" first)
// Asks you to confirm, sets a random 4-number PIN, shows it once, and logs the farmer
// out on every phone.
import "dotenv/config";
import { randomInt } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { normalizeNigerianPhone } from "../src/lib/phone";
import { hashPin } from "../src/lib/pin-hash";
import { isLive } from "./db-target";

const LIVE = process.env.BREDDA_DB_TARGET === "live";

/** A random PIN that is not easy to guess, like 1111 or 1234. */
function temporaryPin(): string {
  for (;;) {
    const pin = String(randomInt(0, 10_000)).padStart(4, "0");
    const d = [...pin].map(Number);
    const same = d.every((x) => x === d[0]);
    const up = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
    const down = d.every((x, i) => i === 0 || x === d[i - 1] - 1);
    if (!same && !up && !down) return pin;
  }
}

function dbHost(): string {
  try {
    return new URL(process.env.DATABASE_URL ?? "").host;
  } catch {
    return "(unknown)";
  }
}

async function main() {
  const raw = process.argv.slice(2).join(" ").trim();
  if (!raw) {
    console.log("Usage: npm run pin:reset -- 0803 123 4567");
    process.exit(1);
  }
  if (!LIVE && isLive(process.env.DATABASE_URL)) {
    console.log("DATABASE_URL is the live database. Use npm run pin:reset:live instead.");
    process.exit(1);
  }
  const phone = normalizeNigerianPhone(raw);
  if (!phone) {
    console.log(`"${raw}" is not a Nigerian mobile number.`);
    process.exit(1);
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const user = await prisma.user.findUnique({
      where: { phone },
      select: {
        id: true,
        createdAt: true,
        _count: { select: { animals: true, sessions: true } },
      },
    });
    if (!user) {
      console.log(`No account for ${phone} on ${dbHost()}.`);
      process.exit(1);
    }

    console.log(`Database:  ${LIVE ? "LIVE " : "dev "}${dbHost()}`);
    console.log(`Farmer:    ${phone}`);
    console.log(`Joined:    ${user.createdAt.toISOString().slice(0, 10)}`);
    console.log(`Animals:   ${user._count.animals}`);
    console.log(`Logged in: ${user._count.sessions} ${user._count.sessions === 1 ? "phone" : "phones"}`);
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question(`\nGive ${phone} a new temporary PIN and log them out everywhere? Type yes: `)).trim();
    rl.close();
    if (answer.toLowerCase() !== "yes") {
      console.log("Nothing changed.");
      return;
    }

    const pin = temporaryPin();
    const pinHash = await hashPin(pin);
    const loggedOut = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { pinHash, failedPinAttempts: 0, lockedUntil: null },
      });
      // Old Forgot PIN codes stop working too.
      await tx.pinResetCode.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
      return (await tx.session.deleteMany({ where: { userId: user.id } })).count;
    });

    console.log(`\nDone. Logged out of ${loggedOut} ${loggedOut === 1 ? "phone" : "phones"}.`);
    console.log(`Temporary PIN: ${pin}`);
    console.log("It is shown only this once and is not saved anywhere. Send it to the farmer privately.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
