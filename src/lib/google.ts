import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/db";
import { requesterHash } from "@/lib/phone-code";
import { clientIp, hit } from "@/lib/rate-limit";
import { createSession, getCurrentUser } from "@/lib/session";
import { signupMode } from "@/lib/verification";

// "Continue with Google": Google's sign-in (OpenID Connect, authorization code with PKCE), done
// with two routes and no library. /api/auth/google/start sends the farmer to Google;
// /api/auth/google/callback takes them back, logs them in (or adds Google in Settings) and
// creates no account by joining: a Google account is matched only by Google's own ID ("sub").

const COOKIE = "bredda-google";
const COOKIE_PATH = "/api/auth/google";
/** A sign-in must come back from Google within this time. */
const LOGIN_MINUTES = 10;
const TIMEOUT_MS = 10_000;

const GOOGLE = {
  auth: "https://accounts.google.com/o/oauth2/v2/auth",
  token: "https://oauth2.googleapis.com/token",
  issuers: ["https://accounts.google.com", "accounts.google.com"],
};

/** The Google keys, or null: then the button is hidden and the routes refuse. */
export function googleConfig(): { clientId: string; secret: string } | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && secret ? { clientId, secret } : null;
}

/** GOOGLE_TEST_ORIGIN is for the tests' fake Google, and only on this computer. */
function endpoints() {
  const raw = process.env.GOOGLE_TEST_ORIGIN?.trim().replace(/\/+$/, "");
  if (raw) {
    const url = new URL(raw);
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost") {
      return { auth: `${url.origin}/o/oauth2/v2/auth`, token: `${url.origin}/token`, issuers: [url.origin] };
    }
  }
  return GOOGLE;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const random = () => randomBytes(32).toString("base64url");

/** This site's address as the visitor used it. Google only accepts the addresses set up for it. */
async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto = h.get("x-forwarded-proto") ?? (local ? "http" : "https");
  return `${proto}://${host}`;
}
const redirectUri = (base: string, path = COOKIE_PATH) => `${base}${path}/callback`;

// ---- Limits on new accounts (returning Google users are never limited) ----

/** New Google accounts per phone or browser (its cookie) in one day, Nigerian time. */
const SIGNUPS_PER_DEVICE_DAY = 3;
/** Taps on "Continue with Google" from one network in an hour, so nobody can fill the table. */
const STARTS_PER_IP_HOUR = 60;

function envLimit(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n >= 0 && process.env[name]?.trim() ? n : fallback;
}
/** New Google accounts from one network (IP) in a day. Many farmers on MTN or Airtel share one. */
export const googleSignupsIpDailyLimit = () => envLimit("GOOGLE_SIGNUPS_IP_DAILY_LIMIT", 10);
/** New Google accounts for the whole app in a day. */
export const googleSignupsDailyLimit = () => envLimit("GOOGLE_SIGNUPS_DAILY_LIMIT", 50);

export type GoogleLimit = "device" | "network" | "app";
class LimitReached extends Error {
  constructor(readonly kind: GoogleLimit) {
    super(kind);
  }
}

// ---- Start ----

/**
 * Remembers this sign-in and returns Google's address to send the farmer to. `linkUserId`: adding
 * Google in Settings, after the PIN was checked. Null when the IP tapped too often.
 */
export async function startGoogle(linkUserId: string | null): Promise<string | null> {
  const config = googleConfig();
  if (!config) return null;
  if ((await hit(prisma, `google-start:ip:${await clientIp()}`, "hour")) > STARTS_PER_IP_HOUR) return null;

  return begin(config, { cookie: COOKIE, path: COOKIE_PATH }, { linkUserId });
}

/** Where a sign-in flow keeps its cookie; Google comes back to `${path}/callback`. */
export type GoogleFlow = { cookie: string; path: string };

/**
 * Remembers one sign-in (and sets its cookie) and returns Google's address. `reauth`: Google must
 * ask for the password again (prompt=login, max_age=0) and say when it did (auth_time).
 */
export async function begin(
  config: { clientId: string; secret: string },
  flow: GoogleFlow,
  data: { linkUserId?: string | null; adminStep?: "SIGN_IN" | "REAUTH"; adminSessionId?: string; backTo?: string },
  { reauth = false }: { reauth?: boolean } = {},
): Promise<string> {
  const token = random();
  const verifier = random();
  const nonce = random();
  await prisma.googleLogin.create({ data: { tokenHash: sha256(token), verifier, nonce, ...data } });
  (await cookies()).set(flow.cookie, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: flow.path,
    maxAge: LOGIN_MINUTES * 60,
  });

  const url = new URL(endpoints().auth);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri(await origin(), flow.path),
    response_type: "code",
    scope: "openid email",
    state: token,
    nonce,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    ...(reauth ? { prompt: "login", max_age: "0" } : { prompt: "select_account" }),
  }).toString();
  return url.toString();
}

// ---- Finish ----

/** Where the callback sends the farmer: a page, with ?google=<what happened> when it did not work. */
export type GoogleOutcome =
  | { to: "today"; newAccount: boolean }
  | { to: "settings"; google: "added" | "taken" | "already" | Problem }
  | { to: "login"; google: Problem | "no-account" | "blocked" | GoogleLimit };
type Problem = "cancelled" | "failed" | "expired" | "unverified" | "off";

type Claims = { iss?: string; aud?: string | string[]; sub?: string; email?: string; email_verified?: boolean | string; nonce?: string; exp?: number; auth_time?: number };

type GoogleRow = NonNullable<Awaited<ReturnType<typeof prisma.googleLogin.findUnique>>>;
/** A checked answer from Google: the sign-in it belongs to and who signed in. */
export type GoogleReturn =
  | { ok: true; row: GoogleRow; sub: string; email: string; authTime: number | null }
  | { ok: false; row: GoogleRow | null; problem: Problem };

/**
 * Checks Google's answer for the sign-in this browser started (its cookie), once only: the state,
 * the code exchange, the ID token (issuer, audience, expiry, nonce) and a verified email.
 */
export async function claim(params: URLSearchParams, flow: GoogleFlow): Promise<GoogleReturn> {
  const config = googleConfig();
  if (!config) return { ok: false, row: null, problem: "off" };

  // The sign-in must be the one this browser started: the state Google returns is the cookie.
  const store = await cookies();
  const token = store.get(flow.cookie)?.value ?? "";
  store.delete({ name: flow.cookie, path: flow.path });
  const state = params.get("state") ?? "";
  if (!token || !same(token, state)) return { ok: false, row: null, problem: "expired" };
  const row = await prisma.googleLogin.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row) return { ok: false, row: null, problem: "expired" };
  const fail = (problem: Problem): GoogleReturn => ({ ok: false, row, problem });

  // Used once only, even if the same answer from Google arrives twice.
  const claimed = await prisma.googleLogin.updateMany({
    where: { id: row.id, usedAt: null, createdAt: { gte: new Date(Date.now() - LOGIN_MINUTES * 60_000) } },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1) return fail("expired");

  if (params.get("error")) return fail(params.get("error") === "access_denied" ? "cancelled" : "failed");
  const code = params.get("code");
  if (!code) return fail("failed");

  const claims = await exchange(code, row.verifier, config, flow.path);
  if (!claims) return fail("failed");
  const { issuers } = endpoints();
  const audOk = Array.isArray(claims.aud) ? claims.aud.includes(config.clientId) : claims.aud === config.clientId;
  if (
    !claims.sub ||
    !audOk ||
    !issuers.includes(claims.iss ?? "") ||
    !claims.exp ||
    claims.exp * 1000 < Date.now() - 60_000 ||
    !claims.nonce ||
    !same(claims.nonce, row.nonce)
  ) {
    console.warn("[google] ID token refused");
    return fail("failed");
  }
  if (claims.email_verified !== true && claims.email_verified !== "true") return fail("unverified");
  const email = (claims.email ?? "").trim().toLowerCase();
  if (!email) return fail("unverified");
  return { ok: true, row, sub: claims.sub, email, authTime: typeof claims.auth_time === "number" ? claims.auth_time : null };
}

export async function finishGoogle(params: URLSearchParams): Promise<GoogleOutcome> {
  const r = await claim(params, { cookie: COOKIE, path: COOKIE_PATH });
  // An admin sign-in never logs a farmer in.
  if (r.row?.adminStep) return { to: "login", google: "expired" };
  if (!r.ok) return r.row?.linkUserId ? { to: "settings", google: r.problem } : { to: "login", google: r.problem };
  if (r.row.linkUserId) return link(r.row.linkUserId, r.sub, r.email);
  return logIn(r.sub, r.email);
}

/** Swaps Google's one-time code for the ID token. Straight from Google over HTTPS, so its claims
 *  are trusted without checking the signature (OpenID Connect Core 3.1.3.7). */
async function exchange(code: string, verifier: string, config: { clientId: string; secret: string }, path: string): Promise<Claims | null> {
  try {
    const res = await fetch(endpoints().token, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.secret,
        redirect_uri: redirectUri(await origin(), path),
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as { id_token?: unknown } | null;
    if (!res.ok || typeof body?.id_token !== "string") {
      console.warn(`[google] token exchange refused: HTTP ${res.status}`);
      return null;
    }
    const payload = body.id_token.split(".")[1];
    return JSON.parse(Buffer.from(payload ?? "", "base64url").toString("utf8")) as Claims;
  } catch (e) {
    console.warn(`[google] token exchange failed: ${(e as Error).name}`);
    return null;
  }
}

/** Settings → Add Google, for the account that typed its PIN. Never moves a Google account. */
async function link(userId: string, sub: string, email: string): Promise<GoogleOutcome> {
  const me = await getCurrentUser();
  if (!me || me.id !== userId) return { to: "login", google: "expired" };
  const owner = await prisma.user.findUnique({ where: { googleSub: sub }, select: { id: true } });
  if (owner) return { to: "settings", google: owner.id === userId ? "already" : "taken" };
  try {
    const { count } = await prisma.user.updateMany({ where: { id: userId, googleSub: null }, data: { googleSub: sub, googleEmail: email } });
    return { to: "settings", google: count === 1 ? "added" : "already" };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { to: "settings", google: "taken" };
    throw e;
  }
}

/** Log in with Google; a new account only while sign-up is by SMS (or open while developing). */
async function logIn(sub: string, email: string): Promise<GoogleOutcome> {
  const existing = await prisma.user.findUnique({ where: { googleSub: sub }, select: { id: true, googleEmail: true, blockedAt: true } });
  if (existing?.blockedAt) return { to: "login", google: "blocked" };
  if (existing) {
    if (existing.googleEmail !== email) await prisma.user.update({ where: { id: existing.id }, data: { googleEmail: email } });
    await createSession(existing.id);
    return { to: "today", newAccount: false };
  }

  const mode = signupMode();
  if (mode !== "sms" && mode !== "open") return { to: "login", google: "no-account" };

  const device = (await requesterHash(true))!;
  const ip = await clientIp();
  try {
    // Counted and created together: a refusal or a failure leaves the counters as they were.
    const user = await prisma.$transaction(async (tx) => {
      if ((await hit(tx, `google-signup:device:${device}`, "day")) > SIGNUPS_PER_DEVICE_DAY) throw new LimitReached("device");
      if ((await hit(tx, `google-signup:ip:${ip}`, "day")) > googleSignupsIpDailyLimit()) throw new LimitReached("network");
      if ((await hit(tx, "google-signup:all", "day")) > googleSignupsDailyLimit()) throw new LimitReached("app");
      return tx.user.create({ data: { googleSub: sub, googleEmail: email }, select: { id: true } });
    });
    await createSession(user.id);
    return { to: "today", newAccount: true };
  } catch (e) {
    if (e instanceof LimitReached) {
      // Only which limit, never the email or IP: to see if real farmers are blocked.
      console.warn(`[google-limit] ${e.kind}`);
      return { to: "login", google: e.kind };
    }
    // The same Google account signing up twice at once: the other one made it, so log in.
    if ((e as { code?: string }).code === "P2002") {
      const made = await prisma.user.findUnique({ where: { googleSub: sub }, select: { id: true } });
      if (made) {
        await createSession(made.id);
        return { to: "today", newAccount: false };
      }
    }
    throw e;
  }
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
