"use server";

import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { allowedEndpoint, pushConfig, sendToPhone } from "@/lib/push";
import { hit } from "@/lib/rate-limit";
import { after } from "next/server";
import { requireUser } from "@/lib/session";

export type PushStatus = {
  /** Phone reminders are set up on the server (VAPID keys). */
  configured: boolean;
  /** The key the phone needs to sign up, when configured. */
  publicKey: string | null;
  /** This phone, in this login, gets reminders. */
  on: boolean;
};

export type PushResult = { ok: true } | { ok: false; error: string };

/** A farmer can have this many phones getting reminders; the oldest drops off after that. */
const MAX_PHONES = 10;
/** "Send me a test" this many times an hour at most. */
const TESTS_PER_HOUR = 5;

async function statusImpl(endpoint: string | null): Promise<PushStatus> {
  const user = await requireUser();
  const config = pushConfig();
  if (!config) return { configured: false, publicKey: null, on: false };
  // On only if the phone still has its push address and it is saved for this login.
  const on = endpoint ? (await prisma.pushSubscription.count({ where: { sessionId: user.sessionId, endpoint } })) > 0 : false;
  return { configured: true, publicKey: config.publicKey, on };
}

type SubscriptionJson = { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };

async function turnOnImpl(sub: SubscriptionJson): Promise<PushResult> {
  const user = await requireUser();
  if (!pushConfig()) return { ok: false, error: "Phone reminders are not ready yet." };

  const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint : "";
  const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh : "";
  const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth : "";
  const base64url = /^[A-Za-z0-9_-]+$/;
  if (
    endpoint.length > 1000 ||
    !allowedEndpoint(endpoint) ||
    !base64url.test(p256dh) ||
    p256dh.length > 200 ||
    !base64url.test(auth) ||
    auth.length > 100
  ) {
    return { ok: false, error: "This phone cannot get reminders." };
  }

  const userAgent = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  // The same phone may have been used by another farmer before: it now belongs only to this
  // farmer and this login.
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId: user.id, sessionId: user.sessionId, endpoint, p256dh, auth, userAgent },
    update: { userId: user.id, sessionId: user.sessionId, p256dh, auth, userAgent, failures: 0 },
    select: { id: true },
  });

  const phones = await prisma.pushSubscription.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (phones.length > MAX_PHONES) {
    await prisma.pushSubscription.deleteMany({ where: { id: { in: phones.slice(MAX_PHONES).map((p) => p.id) } } });
  }
  return { ok: true };
}

async function turnOffImpl(endpoint: string | null): Promise<PushResult> {
  const user = await requireUser();
  // This phone only: by its address if the phone still knows it, else everything in this login.
  await prisma.pushSubscription.deleteMany({
    where: typeof endpoint === "string" && endpoint ? { userId: user.id, endpoint } : { sessionId: user.sessionId },
  });
  return { ok: true };
}

async function sendTestImpl(): Promise<PushResult> {
  const user = await requireUser();
  const config = pushConfig();
  if (!config) return { ok: false, error: "Phone reminders are not ready yet." };
  const phones = await prisma.pushSubscription.findMany({
    where: { sessionId: user.sessionId },
    select: { id: true, userId: true, endpoint: true, p256dh: true, auth: true },
  });
  if (phones.length === 0) return { ok: false, error: "Reminders are off on this phone. Turn them on first." };
  if ((await hit(prisma, `push-test:${user.id}`, "hour")) > TESTS_PER_HOUR) {
    return { ok: false, error: "That is enough tests for now. Try again in an hour." };
  }
  const payload = {
    title: "Bredda",
    body: "This is a test. Reminders are on for this phone.",
    url: "/today",
    tag: "bredda-test",
  };
  const results = await Promise.all(phones.map((p) => sendToPhone(prisma, config, p, payload, "TEST")));
  if (results.includes("sent")) return { ok: true };
  if (results.every((r) => r === "gone")) {
    return { ok: false, error: "This phone stopped taking reminders. Turn them on again." };
  }
  return { ok: false, error: "Could not send. Check your internet and try again." };
}

/** The test alarm rings this long after the tap, so there is time to lock the phone. */
const TEST_ALARM_DELAY_MS = 10_000;

/**
 * "Send me a test alarm": one birth alarm with exactly the real one's settings (urgent: stays on
 * screen, rings again; high urgency), to the phone that tapped it only, 10 seconds later. It
 * shares the "Send me a test" limit, and is a test (PushDelivery TEST): never a reminder sent
 * (PushSend), so it does not show in Messages.
 */
async function sendTestAlarmImpl(endpoint: string | null): Promise<PushResult> {
  const user = await requireUser();
  const config = pushConfig();
  if (!config) return { ok: false, error: "Phone reminders are not ready yet." };
  const phone =
    typeof endpoint === "string" && endpoint
      ? await prisma.pushSubscription.findFirst({
          where: { sessionId: user.sessionId, endpoint },
          select: { id: true, userId: true, endpoint: true, p256dh: true, auth: true },
        })
      : null;
  if (!phone) return { ok: false, error: "Phone reminders are off on this phone. Turn them on first, above." };
  if ((await hit(prisma, `push-test:${user.id}`, "hour")) > TESTS_PER_HOUR) {
    return { ok: false, error: "That is enough tests for now. Try again in an hour." };
  }
  const payload = {
    title: "Bredda",
    body: "URGENT: This is a test. Your birth alarm works.",
    url: "/settings",
    // Its own tag, so it never replaces a real birth alarm on the phone.
    tag: "bredda-birth-test",
    urgent: true,
  };
  // After the answer has gone back, so the farmer has time to lock the phone.
  after(async () => {
    await new Promise((r) => setTimeout(r, TEST_ALARM_DELAY_MS));
    await sendToPhone(prisma, config, phone, payload, "TEST");
  });
  return { ok: true };
}

export async function sendTestAlarm(endpoint: string | null): Promise<PushResult> {
  return measure("action sendTestAlarm", () => sendTestAlarmImpl(typeof endpoint === "string" ? endpoint : null));
}

export async function getPushStatus(endpoint: string | null = null): Promise<PushStatus> {
  return measure("action getPushStatus", () => statusImpl(typeof endpoint === "string" ? endpoint : null));
}

export async function turnOnPush(sub: SubscriptionJson): Promise<PushResult> {
  return measure("action turnOnPush", () => turnOnImpl(sub));
}

export async function turnOffPush(endpoint: string | null): Promise<PushResult> {
  return measure("action turnOffPush", () => turnOffImpl(endpoint));
}

export async function sendTestPush(): Promise<PushResult> {
  return measure("action sendTestPush", () => sendTestImpl());
}
