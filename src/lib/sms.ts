// Sends SMS through Termii, or prints them to the console when no Termii key is set.
// Relative imports only, so scripts can use it too.
import type { Prisma, PrismaClient } from "../generated/prisma/client";

export type SmsStatusValue = "SENT" | "FAILED" | "LOGGED";

export type SmsResult = {
  status: SmsStatusValue;
  provider: "termii" | "console" | "verifynow";
  providerMessageId: string | null;
  response: Prisma.InputJsonValue | null;
  error: string | null;
};

/**
 * Keeps a message in the plain SMS alphabet so it fits 160 characters a page.
 * Termii says these characters cut a page to 70: ; / ^ { } \ [ ~ ] | € ' ”
 * Accents are removed (Ọba -> Oba) and anything outside plain ASCII is dropped.
 */
export function toSmsSafe(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[‘’`´]/g, "")
    .replace(/[“”]/g, '"')
    .replace(/[;/^{}\\[\]~|€']/g, "")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** +2348031234567 -> 2348031234567, the format Termii expects. */
function termiiNumber(e164: string): string {
  return e164.replace(/^\+/, "");
}

function termiiBaseUrl(): string | null {
  const raw = process.env.TERMII_BASE_URL?.trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}

export function smsMode(): "termii" | "console" {
  return process.env.TERMII_API_KEY ? "termii" : "console";
}

/** Sends one SMS. Never throws: failures come back as status FAILED. */
export async function sendSms(toE164: string, message: string): Promise<SmsResult> {
  const apiKey = process.env.TERMII_API_KEY;

  if (!apiKey) {
    // In production the text is never printed: it can hold a sign-up or Forgot PIN code.
    if (process.env.NODE_ENV === "production") {
      console.log(`[SMS not sent: no TERMII_API_KEY] to ${toE164.slice(0, 7)}***${toE164.slice(-4)}`);
    } else {
      console.log(`[SMS not sent: no TERMII_API_KEY] to ${toE164}: ${message}`);
    }
    return { status: "LOGGED", provider: "console", providerMessageId: null, response: null, error: null };
  }

  const baseUrl = termiiBaseUrl();
  const senderId = process.env.TERMII_SENDER_ID;
  if (!baseUrl || !senderId) {
    return {
      status: "FAILED",
      provider: "termii",
      providerMessageId: null,
      response: null,
      error: "TERMII_BASE_URL and TERMII_SENDER_ID must be set when TERMII_API_KEY is set.",
    };
  }

  try {
    const res = await fetch(`${baseUrl}/api/sms/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        to: termiiNumber(toE164),
        from: senderId,
        sms: message,
        type: "plain",
        // Transactional route: reaches numbers on Do-Not-Disturb.
        channel: "dnd",
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    let body: Record<string, unknown> | null = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    const response = { httpStatus: res.status, body: body ?? text.slice(0, 2000) } as Prisma.InputJsonValue;
    const messageId = body && (body.message_id_str ?? body.message_id);

    if (res.ok && (body?.code === "ok" || messageId)) {
      return {
        status: "SENT",
        provider: "termii",
        providerMessageId: messageId ? String(messageId) : null,
        response,
        error: null,
      };
    }
    const reason = body && typeof body.message === "string" ? body.message : `HTTP ${res.status}`;
    return { status: "FAILED", provider: "termii", providerMessageId: null, response, error: reason };
  } catch (e) {
    return {
      status: "FAILED",
      provider: "termii",
      providerMessageId: null,
      response: null,
      error: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
    };
  }
}

type Db = Pick<PrismaClient, "smsLog"> | Pick<Prisma.TransactionClient, "smsLog">;

/** Saves one row in the SMS log and returns its id. */
export async function recordSms(
  db: Db,
  input: {
    userId: string | null;
    phone: string;
    purpose: "REMINDERS" | "PIN_RESET" | "SIGNUP" | "ADD_PHONE";
    /** What to store as the message. Mask secrets before passing it in. */
    message: string;
    result: SmsResult;
  },
): Promise<string> {
  const row = await db.smsLog.create({
    data: {
      userId: input.userId,
      phone: input.phone,
      purpose: input.purpose,
      message: input.message,
      status: input.result.status,
      provider: input.result.provider,
      providerMessageId: input.result.providerMessageId,
      response: input.result.response ?? undefined,
      error: input.result.error,
    },
    select: { id: true },
  });
  return row.id;
}
