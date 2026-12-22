// Phone reminders, the phone's side. Browser-only helpers for the reminder screen and Settings.
// What is kept on the phone (localStorage): how many times the farmer said "Later", whether
// the screen was already offered on Today, and whether reminders were on here (so after logging
// out and in again, one tap turns them back on).
import { currentPlatform, isInstalled } from "./install";

export const PUSH_STORAGE_KEY = "bredda-push";
/** Fired on window by the event logger when a crossing ("Served") is saved. */
export const CROSSING_SAVED_EVENT = "bredda-crossing-saved";
/** The reminder screen is offered at most this many times ("Later" each time). */
export const PUSH_MAX_LATER = 3;

export type PushLocal = { later: number; todayShown: boolean; wasOn: boolean };

export function readPushLocal(): PushLocal {
  try {
    const v = JSON.parse(localStorage.getItem(PUSH_STORAGE_KEY) ?? "null");
    if (v && typeof v === "object") {
      return {
        later: typeof v.later === "number" ? v.later : 0,
        todayShown: v.todayShown === true,
        wasOn: v.wasOn === true,
      };
    }
  } catch {}
  return { later: 0, todayShown: false, wasOn: false };
}

export function writePushLocal(change: Partial<PushLocal>) {
  try {
    localStorage.setItem(PUSH_STORAGE_KEY, JSON.stringify({ ...readPushLocal(), ...change }));
  } catch {}
}

/** iPhone (and iPad) can only get reminders in Bredda put on the home screen. */
export function needsInstallFirst(): boolean {
  return currentPlatform().os === "ios" && !isInstalled();
}

/** This browser can get push messages at all (old browsers and Opera Mini cannot). */
export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function permission(): NotificationPermission | "unsupported" {
  return pushSupported() ? Notification.permission : "unsupported";
}

/** The service worker, waiting for it at most `ms` (it registers after the page has loaded). */
async function worker(ms = 15_000): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("No service worker")), ms)),
  ]);
}

/** This phone's push address, if it already has one. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    return (await reg?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

export type AskResult =
  | { status: "on"; subscription: PushSubscriptionJSON }
  | { status: "blocked" }
  | { status: "dismissed" }
  | { status: "failed" };

/**
 * Opens the phone's own permission box (only if not yet answered) and signs this phone up.
 * Must be called straight from a tap.
 */
export async function askAndSubscribe(publicKey: string): Promise<AskResult> {
  if (!pushSupported()) return { status: "failed" };
  let answer = Notification.permission;
  if (answer === "default") {
    try {
      answer = await Notification.requestPermission();
    } catch {
      return { status: "failed" };
    }
  }
  if (answer === "denied") return { status: "blocked" };
  if (answer !== "granted") return { status: "dismissed" };

  try {
    const reg = await worker();
    const key = keyBytes(publicKey);
    let sub = await reg.pushManager.getSubscription();
    // Signed up with an older key: start again with the current one.
    if (sub && !sameKey(sub.options.applicationServerKey, key)) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    return { status: "on", subscription: sub.toJSON() };
  } catch {
    return { status: "failed" };
  }
}

/** Stops this phone's push address. Returns the address it had, for the server to forget. */
export async function unsubscribeHere(): Promise<string | null> {
  const sub = await currentSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => {});
  return endpoint;
}
