import { connection } from "next/server";
import { finishAdminGoogle } from "@/lib/admin/google";

// Google sends staff back here. Anyone else ends on /admin, which is "not found" for them.
export async function GET(request: Request) {
  await connection();
  const to = await finishAdminGoogle(new URL(request.url).searchParams);
  return new Response(null, { status: 303, headers: { Location: new URL(to, request.url).toString(), "Cache-Control": "no-store" } });
}
