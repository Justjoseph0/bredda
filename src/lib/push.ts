// Sends phone reminders through the phones' own push services (Google for Android, Apple for
// iPhone), with the free web-push library. No paid service. Relative imports only, so the
// daily jobs can be run from a script too.
import { createHash, randomBytes } from "node:crypto";
import webpush from "web-push";
import type { PrismaClient } from "../generated/prisma/client";

export type PushConfig = { publicKey: string; privateKey: string; subject: string };

/**
 * The VAPID keys and contact from the environment, or null when phone reminders are not set up.
 * Without them nothing is offered or sent, the same way SMS is hidden without Termii.
 */
export function pushConfig(): PushConfig | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

/** Push services Bredda will send to. Anything else is refused, so the server never posts to an address a visitor made up. */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

export function allowedEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  // The end-to-end tests run their own fake push service on this computer.
  const testOrigin = process.env.PUSH_TEST_ORIGIN?.trim();
  if (testOrigin && url.origin === testOrigin) return true;
  return url.protocol === "https:" && PUSH_HOSTS.some((h) => h.test(url.hostname));
}

/** `urgent`: the birth alarm. The phone keeps it on screen until tapped and rings again (public/sw.js). */
export type PushPayload = { title: string; body: string; url: string; tag: string; urgent?: boolean };

export type PhoneResult = "sent" | "gone" | "failed";

export type PushKindValue = "MORNING" | "EVENING" | "TEST" | "BIRTH_ALARM" | "MESSAGE";

/** A phone is removed after this many failed sends in a row. */
const MAX_FAILURES = 5;

/**
 * How long the push service keeps a message for a phone that is off, asleep or offline: until
 * the end of the day in Nigeria (UTC+1, no summer time). A phone that comes online later that day
 * still gets the day's reminder; one that comes online the next day does not.
 */
export function secondsLeftToday(now: Date = new Date()): number {
  const lagos = new Date(now.getTime() + 3600_000);
  const midnight = Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate() + 1) - 3600_000;
  return Math.max(60, Math.floor((midnight - now.getTime()) / 1000));
}

/** The token a message carries so the phone can say it showed it. Only its hash is stored. */
export const shownTokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const SHOWN_TOKEN = /^[a-f0-9]{32}$/;

/**
 * Hands one message to the phone's push service, the same way for every Bredda message
 * (reminders, tests, scripts): kept until the end of the day in Lagos, high urgency.
 * Returns the push service's answer; throws (with statusCode) when it refuses.
 */
export function deliver(
  config: PushConfig,
  phone: { endpoint: string; p256dh: string; auth: string },
  payload: PushPayload & { shown?: string },
) {
  return webpush.sendNotification(
    { endpoint: phone.endpoint, keys: { p256dh: phone.p256dh, auth: phone.auth } },
    JSON.stringify(payload),
    {
      vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
      TTL: secondsLeftToday(),
      urgency: "high",
      timeout: 10_000,
    },
  );
}

/**
 * Sends one message to one phone with deliver(). Records the send (PushDelivery) with a token
 * the phone sends back once it has shown it; if recording fails, the message is still sent.
 * Keeps the phone list tidy: a phone the push service says is gone is removed at once, one that
 * keeps failing after 5 tries. Never throws.
 */
export async function sendToPhone(
  prisma: PrismaClient,
  config: PushConfig,
  phone: { id: string; userId: string; endpoint: string; p256dh: string; auth: string },
  payload: PushPayload,
  kind: PushKindValue,
  /** A message from Bredda staff: its deliveries count as its sent, shown and tapped. */
  { messageId }: { messageId?: string } = {},
): Promise<PhoneResult> {
  let deliveryId: string | null = null;
  let shown: string | undefined;
  try {
    const token = randomBytes(16).toString("hex");
    const row = await prisma.pushDelivery.create({
      data: { tokenHash: shownTokenHash(token), userId: phone.userId, phoneId: phone.id, kind, messageId },
      select: { id: true },
    });
    deliveryId = row.id;
    shown = token;
  } catch (e) {
    console.error(`Could not record a push to phone ${phone.id}:`, e);
  }

  let result: PhoneResult;
  try {
    await deliver(config, phone, shown ? { ...payload, shown } : payload);
    result = "sent";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    result = status === 404 || status === 410 ? "gone" : "failed";
    if (result === "failed") console.error(`Push to phone ${phone.id} failed:`, status ?? (e as Error).message);
  }

  if (deliveryId) {
    await prisma.pushDelivery
      .update({ where: { id: deliveryId }, data: { result: result === "sent" ? "SENT" : result === "gone" ? "GONE" : "FAILED" }, select: { id: true } })
      .catch((e) => console.error(`Could not record the push result for phone ${phone.id}:`, e));
  }

  try {
    if (result === "sent") {
      await prisma.pushSubscription.updateMany({ where: { id: phone.id }, data: { failures: 0, lastSentAt: new Date() } });
    } else if (result === "gone") {
      await prisma.pushSubscription.deleteMany({ where: { id: phone.id } });
    } else {
      await prisma.pushSubscription.updateMany({ where: { id: phone.id }, data: { failures: { increment: 1 } } });
      await prisma.pushSubscription.deleteMany({ where: { id: phone.id, failures: { gte: MAX_FAILURES } } });
    }
  } catch (e) {
    console.error(`Could not update phone ${phone.id} after a push:`, e);
  }
  return result;
}
