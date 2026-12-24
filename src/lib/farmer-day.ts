// Records that a farmer opened Bredda today (Lagos date), for the admin Overview's "active"
// and "came back" numbers. Called by proxy.ts on page visits. A small cookie remembers the day
// and the login, so the database is written at most once a day per login.
import { createHash } from "node:crypto";
import { proxyPool } from "./proxy-db";

export const SEEN_COOKIE = "bredda_seen";

export const lagosDate = (at = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(at);

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** The cookie value for this login today: the date and a short piece of the login's hash. */
export const seenValue = (token: string, date = lagosDate()) => `${date}.${hashToken(token).slice(0, 12)}`;

/** Saves today's visit for the farmer with this login. False if the database could not be reached. */
export async function recordFarmerDay(token: string, date = lagosDate()): Promise<boolean> {
  if (token.length > 100) return true;
  try {
    await proxyPool().query(
      `INSERT INTO "FarmerDay" ("userId", date, "firstAt")
       SELECT s."userId", $2::date, (now() AT TIME ZONE 'UTC') FROM "Session" s
       WHERE s."tokenHash" = $1 AND s."expiresAt" > (now() AT TIME ZONE 'UTC')
       ON CONFLICT ("userId", date) DO NOTHING`,
      [hashToken(token), date],
    );
    return true;
  } catch (e) {
    console.error("[farmer-day] could not save the visit:", (e as Error).message);
    return false;
  }
}
