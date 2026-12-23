import { connection } from "next/server";
import { finishGoogle } from "@/lib/google";
import { measure } from "@/lib/perf";

// Google sends the farmer back here after "Continue with Google".
export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  const outcome = await measure("route google callback", () => finishGoogle(url.searchParams));
  const to =
    outcome.to === "today"
      ? outcome.newAccount ? "/today?welcome=google" : "/today"
      : `/${outcome.to}?google=${outcome.google}`;
  return new Response(null, { status: 303, headers: { Location: new URL(to, request.url).toString(), "Cache-Control": "no-store" } });
}
