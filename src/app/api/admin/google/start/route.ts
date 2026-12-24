import { connection } from "next/server";
import { notFound } from "next/navigation";
import { startAdminGoogle } from "@/lib/admin/google";

// Admin sign-in (or sign in again): off to Google. "Not found" when it cannot start.
export async function GET(request: Request) {
  await connection();
  const to = await startAdminGoogle(new URL(request.url).searchParams);
  if (!to) notFound();
  return new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store" } });
}
