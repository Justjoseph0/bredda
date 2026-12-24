// Sends today's MORNING phone reminder to ONE account, with the same code as the 7am job
// (runPushSlot, limited to that account). Nobody else is ever looked at or sent to.
//   npm run push:me -- 0803 123 4567          (dev database, VAPID_* from .env)
//   npm run push:me:live -- you@gmail.com     (live: type "live", then "send"; LIVE_VAPID_* from .env)
// Shows first: the account, the job due, the phones, and whether today's morning reminder was
// already sent. Sends only after you type "send", and only once a day (like the 7am job: if it
// was already sent today it says so and sends nothing). The 6pm reminder is a different slot and
// is not affected. Never prints keys or the phones' push addresses.
import "dotenv/config";
import { createECDH } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { normalizeNigerianPhone } from "../src/lib/phone";
import { pushConfig } from "../src/lib/push";
import { farmerMessage, runPushSlot } from "../src/lib/push-run";
import { hostOf, isLive } from "./db-target";

const LIVE = process.env.BREDDA_DB_TARGET === "live";

function stop(why: string): never {
  console.log(`\nNOT SENT: ${why}`);
  process.exit(1);
}

/** Today in Nigeria (UTC+1, no summer time), YYYY-MM-DD. */
const todayInNigeria = () => new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
const lagos = (d: Date | null | undefined) =>
  d
    ? `${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(d)} Lagos`
    : "never";
function service(endpoint: string): string {
  try {
    const host = new URL(endpoint).hostname;
    if (/googleapis\.com$/.test(host)) return "Android / Chrome";
    if (/push\.apple\.com$/.test(host)) return "iPhone / Safari";
    return "other browser";
  } catch {
    return "unknown";
  }
}

/** The public key must be the one that belongs to the private key; prints neither. */
function keysMatch(publicKey: string, privateKey: string): boolean {
  try {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(privateKey, "base64url"));
    return ecdh.getPublicKey().equals(Buffer.from(publicKey, "base64url"));
  } catch {
    return false;
  }
}

async function main() {
  const raw = process.argv.slice(2).join(" ").trim();
  if (!raw) stop("Usage: npm run push:me:live -- 0803 123 4567   (or your Google email)");
  if (!LIVE && isLive(process.env.DATABASE_URL)) stop("DATABASE_URL is the live database. Use npm run push:me:live instead.");
  const byEmail = raw.includes("@");
  const phone = byEmail ? null : normalizeNigerianPhone(raw);
  if (!byEmail && !phone) stop(`"${raw}" is not a Nigerian mobile number or an email.`);

  const config = pushConfig();
  if (!config) {
    stop(
      LIVE
        ? "LIVE_VAPID_PUBLIC_KEY, LIVE_VAPID_PRIVATE_KEY and LIVE_VAPID_SUBJECT must be set in .env (copy them from Vercel)."
        : "VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must be set in .env.",
    );
  }
  if (!keysMatch(config.publicKey, config.privateKey)) stop("The VAPID public key does not belong to the private key. Check .env.");

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const today = todayInNigeria();
    const now = new Date();
    console.log(`Database: ${LIVE ? "LIVE " : "dev "}${hostOf(process.env.DATABASE_URL)}`);
    console.log(`Now:      ${lagos(now)}, today in Nigeria ${today}`);

    const users = await prisma.user.findMany({
      where: byEmail ? { googleEmail: { equals: raw, mode: "insensitive" } } : { phone },
      select: { id: true, phone: true, googleEmail: true },
    });
    if (users.length === 0) stop(`No account uses ${raw}.`);
    if (users.length > 1) stop(`${users.length} accounts use ${raw}. Use your phone number instead.`);
    const user = users[0];
    console.log(`Account:  ${user.phone ?? "(no phone)"}${user.googleEmail ? ` · Google ${user.googleEmail}` : ""}`);

    // 1. A job due (the same message the 7am job builds).
    const message = await farmerMessage(prisma, user.id, "MORNING", today);
    console.log(`Job due:  ${message ? `yes — the reminder says "${message.body}"` : "no"}`);

    // 2. Devices.
    const phones = await prisma.pushSubscription.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, endpoint: true, failures: true, lastSentAt: true, createdAt: true, session: { select: { expiresAt: true } } },
    });
    const active = phones.filter((p) => p.session.expiresAt > now);
    console.log(`Devices:  ${phones.length} registered, ${active.length} with a valid login (only those get it)`);
    for (const p of phones) {
      console.log(
        `  device ${p.id.slice(-6)}: ${service(p.endpoint)}, on since ${lagos(p.createdAt)}, last sent ${lagos(p.lastSentAt)}, failures ${p.failures}${p.session.expiresAt > now ? "" : ", LOGIN EXPIRED"}`,
      );
    }

    // 3. Already sent today?
    const todayDate = new Date(`${today}T00:00:00Z`);
    const sends = await prisma.pushSend.findMany({
      where: { userId: user.id, date: todayDate },
      select: { slot: true, body: true, createdAt: true, phonesSent: true, phonesFailed: true },
    });
    const morning = sends.find((s) => s.slot === "MORNING");
    console.log(
      `Today:    morning reminder ${morning ? `ALREADY SENT at ${lagos(morning.createdAt)} ("${morning.body}", phones sent ${morning.phonesSent}, failed ${morning.phonesFailed})` : "not sent yet"}; evening ${sends.some((s) => s.slot === "EVENING") ? "sent" : "not sent yet"}`,
    );

    if (!message) stop("you have no job due or late today, so the 7am job would send you nothing either.");
    if (active.length === 0) stop("no device with a valid login has reminders on. Turn them on in Settings on your phone.");
    if (morning) stop("today's morning reminder was already sent to you. It goes once a day; try again tomorrow after 8:00.");

    const hourLagos = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Africa/Lagos" }).format(now));
    if (hourLagos < 8) console.log("\nNote: it is before 8:00. Sending now counts as today's 7am reminder, so the 7am job will skip you today.");
    console.log("\nThe 6pm reminder is separate and still comes tonight if the job is not done by then.");

    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question(`Type "send" to send it to your ${active.length} device(s) only: `)).trim();
    rl.close();
    if (answer !== "send") stop("you did not type send.");

    const summary = await runPushSlot(prisma, "MORNING", today, { onlyUserId: user.id });
    if (!summary) stop("phone reminders are not set up (VAPID).");
    if (summary.farmers !== 1) stop(`expected exactly your account, found ${summary.farmers}. Nothing more was done.`);
    console.log(`\nSent to ${summary.phonesSent} device(s); gone ${summary.phonesGone}; failed ${summary.phonesFailed}.`);
    if (summary.alreadySent) console.log("It had just been sent by something else (the 7am job?), so nothing more was sent.");
    if (summary.phonesFailed) console.log("A failure often means these VAPID keys are not the ones on Vercel. The details are printed above.");
    if (summary.phonesGone) console.log("A device that is gone was removed: turn reminders on again on that phone.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
