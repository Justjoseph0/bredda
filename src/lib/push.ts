// Sends phone reminders through the phones' own push services (Google for Android, Apple for
// iPhone), with the free web-push library. No paid service. Relative imports only, so the
// daily jobs can be run from a script too.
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

export type PushPayload = { title: string; body: string; url: string; tag: string };

export type PhoneResult = "sent" | "gone" | "failed";

/** A phone is removed after this many failed sends in a row. */
const MAX_FAILURES = 5;

/**
 * Sends one message to one phone and keeps the phone list tidy: a phone the push service says
 * is gone is removed at once, one that keeps failing after 5 tries. Never throws.
 *
 * `ttlSeconds`: how long the push service keeps it for a phone that is off. After that it is
 * dropped, so a 7am reminder never arrives at night.
 */
/**
 * Hands one message to the phone's push service, with the options every Bredda reminder uses.
 * Returns the push service's answer; throws (with statusCode) when it refuses.
 */
export function deliver(
  config: PushConfig,
  phone: { endpoint: string; p256dh: string; auth: string },
  payload: PushPayload,
  ttlSeconds: number,
) {
  return webpush.sendNotification(
    { endpoint: phone.endpoint, keys: { p256dh: phone.p256dh, auth: phone.auth } },
    JSON.stringify(payload),
    {
      vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
      TTL: ttlSeconds,
      urgency: "normal",
      timeout: 10_000,
    },
  );
}

export async function sendToPhone(
  prisma: PrismaClient,
  config: PushConfig,
  phone: { id: string; endpoint: string; p256dh: string; auth: string },
  payload: PushPayload,
  ttlSeconds: number,
): Promise<PhoneResult> {
  let result: PhoneResult;
  try {
    await deliver(config, phone, payload, ttlSeconds);
    result = "sent";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    result = status === 404 || status === 410 ? "gone" : "failed";
    if (result === "failed") console.error(`Push to phone ${phone.id} failed:`, status ?? (e as Error).message);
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
