// Read-only: why did a farmer's phone reminder not come? Changes nothing, sends nothing.
//   npm run reminder:check -- 0803 123 4567                          (dev database)
//   npm run reminder:check:live -- 0803 123 4567 you@gmail.com       (live, type "live" first)
//   npm run reminder:check:live -- you@gmail.com --animal Tall_pig
// Give a phone number, a Google email, or both (to see whether they are one account or two).
// Everything runs in a READ ONLY transaction: the database refuses any write.
// Never prints keys, the phones' push addresses, PINs or login tokens.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { normalizeNigerianPhone } from "../src/lib/phone";
import { computeStatus, formatDate } from "../src/lib/breeding";
import { buildPushMessage } from "../src/lib/push-messages";
import { hostOf, isLive } from "./db-target";

const LIVE = process.env.BREDDA_DB_TARGET === "live";
const DAY = 24 * 3600_000;

function stop(message: string): never {
  console.log(message);
  process.exit(1);
}

/** Today in Nigeria (UTC+1, no summer time), YYYY-MM-DD. */
const todayInNigeria = () => new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** "24 Dec 2026 07:12 Lagos". */
const lagos = (d: Date | null | undefined) =>
  d
    ? `${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(d)} Lagos`
    : "never";
/** Which push service, never the address: "Google (Android/Chrome)", "Apple (iPhone)". */
function service(endpoint: string): string {
  let host = "";
  try {
    host = new URL(endpoint).hostname;
  } catch {
    return "unknown";
  }
  if (/googleapis\.com$/.test(host)) return "Google (Android / Chrome)";
  if (/push\.apple\.com$/.test(host)) return "Apple (iPhone / Safari)";
  if (/mozilla\.com$/.test(host)) return "Firefox";
  if (/windows\.com$/.test(host)) return "Windows";
  return "other";
}
/** "Android 14, Chrome 131" style, from the user agent. */
function device(ua: string | null): string {
  if (!ua) return "unknown device";
  const os = ua.match(/Android [\d.]+|iPhone OS [\d_]+|Mac OS X [\d_]+|Windows NT [\d.]+/)?.[0]?.replace(/_/g, ".") ?? "unknown OS";
  const app = /CriOS|Chrome\/[\d]+/.test(ua) ? `Chrome ${ua.match(/(?:Chrome|CriOS)\/(\d+)/)?.[1] ?? ""}` : /Safari/.test(ua) ? "Safari" : /Firefox/.test(ua) ? "Firefox" : "browser";
  return `${os}, ${app}`.trim();
}
const hr = (title: string) => console.log(`\n== ${title} ${"=".repeat(Math.max(0, 56 - title.length))}`);

async function main() {
  const argv = process.argv.slice(2);
  const at = argv.indexOf("--animal");
  const animalName = at >= 0 ? argv[at + 1] : "Tall_pig";
  // Without --animal, indexOf is -1: drop nothing (at + 1 would be 0, the first word).
  const words = at >= 0 ? argv.filter((_, i) => i !== at && i !== at + 1) : argv;
  if (at >= 0 && !animalName) stop("--animal needs a name, e.g. --animal Tall_pig");
  const emails = words.filter((w) => w.includes("@")).map((w) => w.toLowerCase());
  const phoneText = words.filter((w) => !w.includes("@")).join(" ").trim();
  const phone = phoneText ? normalizeNigerianPhone(phoneText) : null;
  if (phoneText && !phone) stop(`"${phoneText}" is not a Nigerian mobile number.`);
  if (!phone && emails.length === 0) stop("Usage: npm run reminder:check -- 0803 123 4567 [you@gmail.com] [--animal Tall_pig]");
  if (!LIVE && isLive(process.env.DATABASE_URL)) stop("DATABASE_URL is the live database. Use npm run reminder:check:live instead.");

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const today = todayInNigeria();
  const todayDate = new Date(`${today}T00:00:00Z`);
  const now = new Date();
  console.log(`Database: ${LIVE ? "LIVE " : "dev "}${hostOf(process.env.DATABASE_URL)}   (read-only)`);
  console.log(`Now:      ${lagos(now)}   today in Nigeria: ${today}`);

  try {
    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");

        // ---- Accounts ----
        hr("Accounts");
        const users = await tx.user.findMany({
          where: { OR: [...(phone ? [{ phone }] : []), ...emails.map((e) => ({ googleEmail: { equals: e, mode: "insensitive" as const } }))] },
          orderBy: { createdAt: "asc" },
          select: { id: true, phone: true, googleEmail: true, googleSub: true, reminderSmsEnabled: true, createdAt: true },
        });
        if (users.length === 0) stop("No account found for what you gave.");
        for (const [i, u] of users.entries()) {
          console.log(
            `Account ${i + 1}: ${u.phone ?? "(no phone)"}${u.googleEmail ? ` · Google ${u.googleEmail}` : u.googleSub ? " · Google (no email)" : ""} · joined ${lagos(u.createdAt)}`,
          );
        }
        if (users.length > 1) console.log(`!! ${users.length} SEPARATE accounts: your phone number and your Google email are not the same account.`);
        else if (phone && emails.length && !(users[0].phone === phone && emails.includes(users[0].googleEmail ?? ""))) {
          console.log("!! Only one of the two you gave has an account; the other has none.");
        } else console.log("One account.");

        for (const [i, u] of users.entries()) {
          hr(`Account ${i + 1}: ${u.phone ?? u.googleEmail ?? "?"}`);

          // ---- Logins ----
          const sessions = await tx.session.findMany({
            where: { userId: u.id },
            orderBy: { createdAt: "desc" },
            select: { id: true, createdAt: true, expiresAt: true },
          });
          const valid = sessions.filter((s) => s.expiresAt > now);
          console.log(`Logged in on ${valid.length} phone(s)/browser(s) now; ${sessions.length - valid.length} expired login(s) kept.`);
          for (const s of sessions.slice(0, 5)) {
            console.log(`  login from ${lagos(s.createdAt)}, ${s.expiresAt > now ? `valid until ${iso(s.expiresAt)}` : `EXPIRED ${iso(s.expiresAt)}`}`);
          }

          // ---- The animal ----
          const animals = await tx.animal.findMany({
            where: { userId: u.id, name: { equals: animalName, mode: "insensitive" } },
            select: {
              id: true,
              name: true,
              tagNumber: true,
              type: true,
              sex: true,
              createdAt: true,
              breedingEvents: { orderBy: [{ date: "asc" }, { createdAt: "asc" }], select: { type: true, date: true, createdAt: true } },
              reminders: {
                orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
                select: { type: true, dueDate: true, status: true, snoozedUntil: true, completedAt: true, cancelledAt: true, createdAt: true, sentAt: true },
              },
            },
          });
          const allAnimals = await tx.animal.count({ where: { userId: u.id } });
          console.log(`\nAnimals: ${allAnimals}. Named "${animalName}": ${animals.length}.`);
          for (const a of animals) {
            const status = a.sex === "FEMALE" ? computeStatus(a.breedingEvents, a.type, today) : null;
            console.log(`  ${a.name} (${a.type.toLowerCase()}, ${a.sex.toLowerCase()}${a.tagNumber ? `, tag ${a.tagNumber}` : ""}), added ${lagos(a.createdAt)}`);
            if (status) console.log(`  Status: ${status.status}${status.dueDate ? `, birth expected ${formatDate(status.dueDate)}` : ""}`);
            const crossings = a.breedingEvents.filter((e) => e.type === "SERVED");
            console.log(`  Crossing date(s): ${crossings.map((e) => `${iso(e.date)} (entered ${lagos(e.createdAt)})`).join("; ") || "none"}`);
            console.log(`  Events: ${a.breedingEvents.map((e) => `${e.type} ${iso(e.date)}`).join(", ") || "none"}`);
            const next = a.reminders.find((r) => r.status === "PENDING");
            console.log(`  Next job: ${next ? `${next.type} on ${iso(next.dueDate)}${iso(next.dueDate) === today ? " (TODAY)" : ""}` : "none"}`);
            for (const r of a.reminders) {
              const extra = [
                r.snoozedUntil ? `snoozed to ${iso(r.snoozedUntil)}` : "",
                r.completedAt ? `done ${lagos(r.completedAt)}` : "",
                r.cancelledAt ? `cancelled ${lagos(r.cancelledAt)}` : "",
                r.sentAt ? `SMS ${lagos(r.sentAt)}` : "",
              ].filter(Boolean);
              console.log(`    ${r.type.padEnd(16)} due ${iso(r.dueDate)}  ${r.status.padEnd(9)} ${extra.join(" · ")}`);
            }
          }

          // ---- Phone reminders ----
          const phones = await tx.pushSubscription.findMany({
            where: { userId: u.id },
            orderBy: { createdAt: "asc" },
            select: { id: true, endpoint: true, userAgent: true, failures: true, lastSentAt: true, createdAt: true, session: { select: { expiresAt: true } } },
          });
          const active = phones.filter((p) => p.session.expiresAt > now);
          console.log(`\nPhone reminders: ${active.length > 0 ? "ON" : "OFF"} — ${phones.length} phone(s) registered, ${active.length} with a valid login.`);
          for (const p of phones) {
            console.log(
              `  phone ${p.id.slice(-6)}: ${service(p.endpoint)}, ${device(p.userAgent)}; turned on ${lagos(p.createdAt)}; last sent ${lagos(p.lastSentAt)}; failures in a row ${p.failures}; login ${p.session.expiresAt > now ? "valid" : "EXPIRED"}`,
            );
          }

          // ---- Each message, per phone: sent (push service answer) and shown (by the phone) ----
          const deliveries = await tx.pushDelivery.findMany({
            where: { userId: u.id, sentAt: { gt: new Date(now.getTime() - 7 * DAY) } },
            orderBy: { sentAt: "desc" },
            take: 20,
            select: { phoneId: true, kind: true, result: true, sentAt: true, shownAt: true },
          });
          console.log(`\nMessages to each phone, last 7 days (newest first): ${deliveries.length === 0 ? "none recorded" : ""}`);
          for (const d of deliveries) {
            const to = d.phoneId ? `phone ${d.phoneId.slice(-6)}` : "a phone since removed";
            const answer = d.result === "SENT" ? "accepted" : d.result === "GONE" ? "phone GONE" : d.result === "FAILED" ? "FAILED" : "no answer recorded";
            const shown = d.shownAt
              ? `shown ${lagos(d.shownAt)}`
              : d.result === "SENT"
                ? "NOT shown (phone off or offline until midnight, notifications blocked, or an older app version)"
                : "not shown";
            console.log(`  ${d.kind.padEnd(7)} to ${to}: sent ${lagos(d.sentAt)} (${answer}); ${shown}`);
          }
          console.log(`SMS reminders setting: ${u.reminderSmsEnabled ? "on" : "off"} (texts only go out when Termii is set up).`);

          // ---- What was sent ----
          const sends = await tx.pushSend.findMany({
            where: { userId: u.id },
            orderBy: { createdAt: "desc" },
            take: 10,
            select: { date: true, slot: true, body: true, phonesSent: true, phonesFailed: true, createdAt: true },
          });
          console.log(`\nLast phone reminders (newest first): ${sends.length === 0 ? "none ever recorded" : ""}`);
          for (const s of sends) {
            console.log(`  ${iso(s.date)} ${s.slot.padEnd(7)} at ${lagos(s.createdAt)}: "${s.body}" — phones sent ${s.phonesSent}, failed ${s.phonesFailed}`);
          }
          const todayMorning = sends.find((s) => iso(s.date) === today && s.slot === "MORNING");
          console.log(`Today's morning reminder: ${todayMorning ? `recorded at ${lagos(todayMorning.createdAt)}` : "NOT recorded"}`);

          // What the 7am job would say to this account today (worked out here, nothing is sent).
          const jobAnimal = { select: { id: true, name: true, tagNumber: true, type: true, breedingEvents: { select: { type: true, date: true, createdAt: true }, orderBy: [{ date: "desc" as const }, { createdAt: "desc" as const }], take: 20 } } };
          const dueOrLate = await tx.reminder.findMany({
            where: { animal: { userId: u.id }, dueDate: { lte: todayDate }, OR: [{ status: "PENDING" }, { type: "BIRTH_DUE", status: "DONE", resultEventId: null }] },
            orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
            select: { id: true, type: true, dueDate: true, status: true, snoozedUntil: true, resultEventId: true, animal: jobAnimal },
          });
          const comingUp = await tx.reminder.findMany({
            where: { animal: { userId: u.id }, status: "PENDING", dueDate: { gt: todayDate, lte: new Date(todayDate.getTime() + 6 * DAY) } },
            select: { id: true, type: true, dueDate: true, animal: jobAnimal },
          });
          const would = buildPushMessage("MORNING", today, { dueOrLate, comingUp });
          console.log(`The 7am job would send today: ${would ? `"${would.body}"` : "nothing (no job due)"}`);

          const sms = await tx.smsLog.findMany({
            where: { userId: u.id, purpose: "REMINDERS" },
            orderBy: { createdAt: "desc" },
            take: 3,
            select: { status: true, error: true, createdAt: true },
          });
          if (sms.length) {
            console.log("Last reminder SMS:");
            for (const s of sms) console.log(`  ${lagos(s.createdAt)}: ${s.status}${s.error ? ` — ${s.error.slice(0, 120)}` : ""}`);
          }
        }

        // ---- Did the 7am job run today? (counts only, no other farmer's details) ----
        hr("Did the 7am job run today? (all farmers, counts only)");
        const morning = await tx.pushSend.aggregate({
          where: { date: todayDate, slot: "MORNING" },
          _count: true,
          _min: { createdAt: true },
          _max: { createdAt: true },
        });
        console.log(
          `Morning reminders recorded today: ${morning._count}${morning._count ? `, between ${lagos(morning._min.createdAt)} and ${lagos(morning._max.createdAt)}` : ""}`,
        );
        const lastAny = await tx.pushSend.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true, slot: true } });
        console.log(`Last phone reminder to anyone: ${lastAny ? `${lastAny.slot} ${lagos(lastAny.createdAt)}` : "none ever"}`);
        console.log(`Phones registered (all farmers): ${await tx.pushSubscription.count()}, with a valid login: ${await tx.pushSubscription.count({ where: { session: { expiresAt: { gt: now } } } })}`);
        // The same job deletes Google sign-in taps older than 1 hour and codes older than 2 days.
        // Older rows still being there means it has not run since they got old.
        const oldestGoogle = await tx.googleLogin.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } });
        const oldestCode = await tx.phoneVerification.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } });
        console.log(`Oldest Google sign-in tap kept: ${lagos(oldestGoogle?.createdAt)} (the 7am job deletes ones older than 1 hour)`);
        console.log(`Oldest SMS code request kept:   ${lagos(oldestCode?.createdAt)} (the 7am job deletes ones older than 2 days)`);
      },
      { timeout: 60_000, maxWait: 20_000 },
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
