import { connection } from "next/server";
import { googleConfig, startGoogle } from "@/lib/google";
import { measure } from "@/lib/perf";

// "Continue with Google" on the login and sign-up pages: off to Google, which comes back to
// /api/auth/google/callback. (Adding Google in Settings starts from a server action instead,
// after the PIN is checked.)
export async function GET(request: Request) {
  await connection();
  const url = googleConfig() ? await measure("route google start", () => startGoogle(null)) : null;
  const to = url ?? new URL(`/login?google=${googleConfig() ? "busy" : "off"}`, request.url).toString();
  return new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store" } });
}
