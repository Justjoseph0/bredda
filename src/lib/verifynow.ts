import "server-only";

// VerifyNow by Message Central: sends sign-up and Forgot PIN codes by SMS and checks them.
// VerifyNow makes the code; Bredda only passes on what the farmer typed and never stores or logs it.
// SMS only: flowType is always SMS, never WhatsApp and never a fallback to another channel.
// Server only. The key and the login token are never printed.

const DEFAULT_BASE = "https://cpaas.messagecentral.com";
const TIMEOUT_MS = 15_000;
// The token's lifetime is not documented. Reuse it for a while, and get a new one if refused.
const TOKEN_REUSE_MS = 15 * 60_000;

/** VerifyNow is ready only when both settings are there. */
export function verifyNowReady(): boolean {
  return Boolean(process.env.VERIFYNOW_CUSTOMER_ID?.trim() && process.env.VERIFYNOW_KEY?.trim());
}

/** VERIFYNOW_BASE_URL is for the tests' fake VerifyNow: plain http only on this computer. */
function baseUrl(): string {
  const raw = process.env.VERIFYNOW_BASE_URL?.trim().replace(/\/+$/, "");
  if (!raw) return DEFAULT_BASE;
  const url = new URL(raw);
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol !== "https:" && !local) return DEFAULT_BASE;
  return raw;
}

let cachedToken: { token: string; at: number } | null = null;

async function getToken(fresh: boolean): Promise<string> {
  if (!fresh && cachedToken && Date.now() - cachedToken.at < TOKEN_REUSE_MS) return cachedToken.token;
  const customerId = process.env.VERIFYNOW_CUSTOMER_ID?.trim() ?? "";
  const key = Buffer.from(process.env.VERIFYNOW_KEY?.trim() ?? "").toString("base64");
  const url = `${baseUrl()}/auth/v1/authentication/token?customerId=${encodeURIComponent(customerId)}&key=${encodeURIComponent(key)}&scope=NEW&country=234`;
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  const data = body?.data as Record<string, unknown> | undefined;
  const token = body?.token ?? data?.token ?? body?.authToken ?? data?.authToken;
  if (!res.ok || typeof token !== "string" || !token) {
    throw new Error(`token refused: HTTP ${res.status} responseCode ${String(body?.responseCode ?? "-")}`);
  }
  cachedToken = { token, at: Date.now() };
  return token;
}

type Reply = { http: number; code: number; message: string; data: Record<string, unknown> };

/** One call with the token; a refused token is renewed once. */
async function call(path: string, method: "GET" | "POST"): Promise<Reply> {
  for (const fresh of [false, true]) {
    const token = await getToken(fresh);
    const res = await fetch(`${baseUrl()}${path}`, {
      method,
      headers: { authToken: token },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if ((res.status === 401 || res.status === 403) && !fresh) {
      cachedToken = null;
      continue;
    }
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return {
      http: res.status,
      code: Number(body?.responseCode ?? res.status),
      message: typeof body?.message === "string" ? body.message.slice(0, 200) : "",
      data: (body?.data as Record<string, unknown>) ?? {},
    };
  }
  throw new Error("token refused twice");
}

/** For logs: what VerifyNow answered, without anything secret. */
function describe(r: Reply): string {
  const err = typeof r.data.errorMessage === "string" ? ` ${r.data.errorMessage.slice(0, 200)}` : "";
  return `HTTP ${r.http} responseCode ${r.code} ${r.message}${err}`.trim();
}

/** +2348031234567 -> 8031234567 */
function nationalNumber(e164: string): string {
  return e164.replace(/^\+234/, "");
}

export type SendResult =
  | { ok: true; verificationId: string; detail: string }
  /**
   * busy: VerifyNow still has a live code for this number. down: anything else went wrong.
   * answered: VerifyNow replied with a refusal, so no SMS went out. False after a timeout or a
   * network error, when the SMS may still have gone out.
   */
  | { ok: false; kind: "busy" | "down"; answered: boolean; detail: string };

/** Asks VerifyNow to send a 6-number code by SMS to a Nigerian number. Never throws. */
export async function sendCode(e164: string): Promise<SendResult> {
  try {
    const r = await call(
      `/verification/v3/send?countryCode=234&mobileNumber=${nationalNumber(e164)}&flowType=SMS&otpLength=6`,
      "POST",
    );
    const id = r.data.verificationId;
    if (r.http === 200 && r.code === 200 && (typeof id === "string" || typeof id === "number")) {
      return { ok: true, verificationId: String(id), detail: describe(r) };
    }
    return { ok: false, kind: r.code === 506 ? "busy" : "down", answered: true, detail: describe(r) };
  } catch (e) {
    return { ok: false, kind: "down", answered: false, detail: e instanceof Error ? `${e.name}: ${e.message}` : "error" };
  }
}

export type CheckResult = "right" | "wrong" | "expired" | "used" | "too-many" | "down";

/** Asks VerifyNow whether the code is right. Never throws, and never logs the code. */
export async function checkCode(verificationId: string, code: string): Promise<{ result: CheckResult; detail: string }> {
  try {
    const r = await call(
      `/verification/v3/validateOtp?verificationId=${encodeURIComponent(verificationId)}&code=${encodeURIComponent(code)}`,
      "GET",
    );
    const detail = describe(r);
    if (r.http === 200 && r.code === 200 && r.data.verificationStatus === "VERIFICATION_COMPLETED") {
      return { result: "right", detail };
    }
    const byCode: Record<number, CheckResult> = {
      700: "wrong",
      702: "wrong",
      703: "used",
      705: "expired",
      505: "expired",
      800: "too-many",
    };
    return { result: byCode[r.code] ?? "down", detail };
  } catch (e) {
    return { result: "down", detail: e instanceof Error ? `${e.name}: ${e.message}` : "error" };
  }
}
