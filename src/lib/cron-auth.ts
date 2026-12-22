import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * True when the request carries Vercel Cron's secret: `Authorization: Bearer <CRON_SECRET>`.
 * Without CRON_SECRET set, every daily job is closed to everyone.
 */
export function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
