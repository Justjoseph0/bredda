// Sends ONE message you write to the iPhone on YOUR account, the way the 7am reminder is sent
// (title "Bredda", the morning TTL, the same urgency, shown by the same service worker).
//   npm run push:text -- 0803 123 4567 Check on JJ          (dev database, VAPID_* from .env)
//   npm run push:text:live -- 0803 123 4567 Check on JJ     (live: type "live", then "send"; LIVE_VAPID_* from .env)
//   ... -- 0803 123 4567 --phone a1b2c3 Check on JJ         (only if your account has more than one iPhone)
// Only an iPhone (Apple's push service, iPhone browser) with a valid login on that account; never a
// laptop, never another account. It has its own tag and is not recorded as a morning or evening
// reminder, so today's reminders still come. Prints Apple's answer, never keys or push addresses.
import "dotenv/config";
import { createECDH } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { normalizeNigerianPhone } from "../src/lib/phone";
import { deliver, pushConfig } from "../src/lib/push";
import { TTL_SECONDS } from "../src/lib/push-run";
import { hostOf, isLive } from "./db-target";

const LIVE = process.env.BREDDA_DB_TARGET === "live";
const MAX_TEXT = 200;

function stop(why: string): never {
  console.log(`\nNOT SENT: ${why}`);
  process.exit(1);
}

const lagos = (d: Date | null | undefined) =>
  d
    ? `${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(d)} Lagos`
    : "never";

/** Apple's push service (or, in the tests only, the fake one's /apple/ addresses). */
function viaApple(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol === "https:" && /(^|\.)push\.apple\.com$/.test(url.hostname)) return true;
  const testOrigin = process.env.PUSH_TEST_ORIGIN?.trim();
  return !LIVE && !!testOrigin && url.origin === testOrigin && url.pathname.startsWith("/apple/");
}

/** "iOS 18.2, Safari" style, from the browser's user agent. */
function device(ua: string | null): string {
  if (!ua) return "unknown device";
  const os = ua.match(/iPhone OS ([\d_]+)/)?.[1]?.replace(/_/g, ".");
  return `iPhone${os ? `, iOS ${os}` : ""}`;
}

function keysMatch(publicKey: string, privateKey: string): boolean {
  try {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(privateKey, "base64url"));
    return ecdh.getPublicKey().equals(Buffer.from(publicKey, "base64url"));
  } catch {
    return false;
  }
}

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(question)).trim();
  rl.close();
  return answer;
}

async function main() {
  // The number first (digits, spaces, +), then the text. --phone picks one of several iPhones.
  const argv = process.argv.slice(2);
  const at = argv.indexOf("--phone");
  const pick = at >= 0 ? argv[at + 1]?.toLowerCase() : null;
  if (at >= 0 && !pick) stop("--phone needs the 6 letters shown for that iPhone.");
  const words = at >= 0 ? argv.filter((_, i) => i !== at && i !== at + 1) : argv;
  let i = 0;
  while (i < words.length && /^[+\d()-]+$/.test(words[i])) i++;
  const phoneText = words.slice(0, i).join(" ");
  const text = words.slice(i).join(" ").replace(/\s+/g, " ").trim();
  const usage = "Usage: npm run push:text:live -- 0803 123 4567 Check on JJ";
  if (!phoneText || !text) stop(usage);
  if (text.length > MAX_TEXT) stop(`The text is ${text.length} letters; keep it to ${MAX_TEXT}.`);
  const phone = normalizeNigerianPhone(phoneText);
  if (!phone) stop(`"${phoneText}" is not a Nigerian mobile number.`);
  if (!LIVE && isLive(process.env.DATABASE_URL)) stop("DATABASE_URL is the live database. Use npm run push:text:live instead.");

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
    const now = new Date();
    console.log(`Database: ${LIVE ? "LIVE " : "dev "}${hostOf(process.env.DATABASE_URL)}`);
    const user = await prisma.user.findUnique({ where: { phone }, select: { id: true, phone: true, googleEmail: true } });
    if (!user) stop(`No account uses ${phoneText}.`);
    console.log(`Account:  ${user.phone}${user.googleEmail ? ` · Google ${user.googleEmail}` : ""}`);

    const all = await prisma.pushSubscription.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, endpoint: true, p256dh: true, auth: true, userAgent: true, lastSentAt: true, createdAt: true, session: { select: { expiresAt: true } } },
    });
    const iphones = all.filter((p) => viaApple(p.endpoint) && /iPhone/.test(p.userAgent ?? "") && p.session.expiresAt > now);
    const short = (id: string) => id.slice(-6).toLowerCase();
    console.log(`Devices:  ${all.length} with reminders on; ${iphones.length} of them an iPhone with a valid login (only an iPhone can get this)`);
    for (const p of iphones) console.log(`  iPhone ${short(p.id)}: ${device(p.userAgent)}, on since ${lagos(p.createdAt)}, last sent ${lagos(p.lastSentAt)}`);

    let target = iphones[0];
    if (iphones.length === 0) stop("no iPhone with a valid login has reminders on for this account. Turn them on in Settings on your iPhone.");
    if (pick) {
      const chosen = iphones.find((p) => short(p.id) === pick);
      if (!chosen) stop(`no iPhone "${pick}" on this account.`);
      target = chosen;
    } else if (iphones.length > 1) {
      stop(`${iphones.length} iPhones. Run it again with --phone and the 6 letters of the one to use.`);
    }

    const payload = { title: "Bredda", body: text, url: "/today", tag: `bredda-message-${now.getTime()}` };
    console.log(`\nTo:       iPhone ${short(target.id)} only`);
    console.log(`Message:  "${payload.title}: ${payload.body}" (kept by Apple for ${TTL_SECONDS.MORNING / 3600} hours, like the 7am reminder)`);
    console.log("Not saved as today's morning or evening reminder: those still come as usual.");
    if ((await ask('\nType "send" to send it: ')) !== "send") stop("you did not type send.");

    try {
      const answer = await deliver(config, target, payload, TTL_SECONDS.MORNING);
      const id = answer.headers?.["apns-id"];
      console.log(`\nApple answered: ${answer.statusCode} (accepted)${id ? `, apns-id ${id}` : ""}.`);
      console.log("Accepted means Apple will deliver it when the iPhone is reachable, within the time above.");
    } catch (e) {
      const err = e as { statusCode?: number; body?: string; message?: string };
      if (err.statusCode) {
        console.log(`\nApple answered: ${err.statusCode} (refused)${err.body ? `: ${String(err.body).slice(0, 300)}` : ""}`);
        if (err.statusCode === 410 || err.statusCode === 404) console.log("This iPhone's registration is gone: turn reminders on again in Settings on the iPhone.");
        if (err.statusCode === 403) console.log("Apple refused the keys: these LIVE_VAPID keys are probably not the ones on Vercel.");
      } else {
        console.log(`\nCould not reach Apple: ${(err.message ?? String(e)).split("\n")[0].replace(/https?:\/\/\S+/g, "[push address]")}`);
      }
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message.replace(/https?:\/\/\S+/g, "[address]") : e);
  process.exit(1);
});
