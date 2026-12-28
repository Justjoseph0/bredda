import { prisma } from "@/lib/db";
import { SHOWN_TOKEN, shownTokenHash } from "@/lib/push";

// The phone's service worker calls this when the farmer taps a notification, with the same token
// it sends after showing it. Only that phone knows the token. Always 204, matched or not; no login
// needed (the phone may be logged out by then). Counts as "tapped" in the admin's Messages.

const MAX_AGE_MS = 14 * 24 * 3600_000;

export async function POST(request: Request) {
  const done = new Response(null, { status: 204 });
  if (Number(request.headers.get("content-length") ?? "0") > 200) return done;
  let token: unknown;
  try {
    token = ((await request.json()) as { token?: unknown })?.token;
  } catch {
    return done;
  }
  if (typeof token !== "string" || !SHOWN_TOKEN.test(token)) return done;
  try {
    await prisma.pushDelivery.updateMany({
      where: { tokenHash: shownTokenHash(token), tappedAt: null, sentAt: { gt: new Date(Date.now() - MAX_AGE_MS) } },
      // Tapped means it was shown, even if the "shown" call was lost.
      data: { tappedAt: new Date() },
    });
    await prisma.pushDelivery.updateMany({ where: { tokenHash: shownTokenHash(token), shownAt: null }, data: { shownAt: new Date() } });
  } catch (e) {
    console.error("Could not record a tapped notification:", e);
  }
  return done;
}
