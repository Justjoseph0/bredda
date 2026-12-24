import { prisma } from "@/lib/db";
import { SHOWN_TOKEN, shownTokenHash } from "@/lib/push";

// The phone's service worker calls this after it has shown a notification, with the token that
// came inside that (encrypted) message. Only the phone that got the message knows the token, so
// nobody can mark another farmer's message, and nothing is ever read back from here: the answer
// is always 204, whether or not the token matched. No login needed (the phone may be logged out
// by then); the token is the proof.

/** Shown later than this after sending is not believed (the push service drops it by midnight anyway). */
const MAX_AGE_MS = 2 * 24 * 3600_000;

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
      where: { tokenHash: shownTokenHash(token), shownAt: null, sentAt: { gt: new Date(Date.now() - MAX_AGE_MS) } },
      data: { shownAt: new Date() },
    });
  } catch (e) {
    console.error("Could not record a shown phone reminder:", e);
  }
  return done;
}
