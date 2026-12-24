import "server-only";
import { prisma } from "@/lib/db";
import { begin, claim, googleConfig, type GoogleFlow } from "@/lib/google";
import { clientIp, hit } from "@/lib/rate-limit";
import { REAUTH_MINUTES, ownerEmails } from "./rules";
import { allowStaff, audit, createAdminSession, getStaff, safeBack } from "./staff";

// Admin sign-in with Google: its own cookie and return address, never a farmer login.
//   /api/admin/google/start                      sign in (the only way in; there is no admin login page)
//   /api/admin/google/start?step=reauth&back=..  sign in again before a risky action
//   /api/admin/google/callback                   Google comes back here
// Anyone Google signs in who is not staff is sent to /admin, which is "not found" for them.

const FLOW: GoogleFlow = { cookie: "bredda-admin-google", path: "/api/admin/google" };
const STARTS_PER_IP_HOUR = 30;

/** Google's address, or null (not set up, too many tries, or re-auth without an admin login). */
export async function startAdminGoogle(params: URLSearchParams): Promise<string | null> {
  const config = googleConfig();
  if (!config) return null;
  if ((await hit(prisma, `admin-google-start:ip:${await clientIp()}`, "hour")) > STARTS_PER_IP_HOUR) return null;
  if (params.get("step") === "reauth") {
    const staff = await getStaff();
    if (!staff) return null;
    return begin(config, FLOW, { adminStep: "REAUTH", adminSessionId: staff.sessionId, backTo: safeBack(params.get("back")) }, { reauth: true });
  }
  return begin(config, FLOW, { adminStep: "SIGN_IN" });
}

/** Where to go after Google: an admin page (or /admin, "not found" for anyone not staff). */
export async function finishAdminGoogle(params: URLSearchParams): Promise<string> {
  const r = await claim(params, FLOW);
  if (!r.ok || !r.row.adminStep) {
    if (r.row?.adminStep === "REAUTH") return r.row.backTo ?? "/admin";
    return "/admin";
  }

  if (r.row.adminStep === "SIGN_IN") {
    const staffId = await allowStaff(r.sub, r.email);
    if (!staffId) {
      console.warn("[admin] Google sign-in refused: not staff");
      return "/admin";
    }
    await createAdminSession(staffId);
    const staff = await getStaffAfterSignIn(staffId);
    if (staff) await audit(staff, "signed_in");
    return "/admin";
  }

  // REAUTH: the same person, on the same admin login, who typed their password just now.
  const staff = await getStaff();
  const fresh = r.authTime !== null && r.authTime * 1000 > Math.max(Date.now() - REAUTH_MINUTES * 60_000, r.row.createdAt.getTime() - 60_000);
  const back = r.row.backTo ?? "/admin";
  if (!staff || staff.sessionId !== r.row.adminSessionId || !fresh) return back;
  const same = await prisma.staff.findFirst({ where: { id: staff.staffId, email: r.email, googleSub: r.sub }, select: { id: true } });
  if (!same) return back;
  await prisma.adminSession.update({ where: { id: staff.sessionId }, data: { reauthAt: new Date() } });
  await audit(staff, "signed_in_again");
  return back;
}

async function getStaffAfterSignIn(staffId: string) {
  const s = await prisma.staff.findUnique({ where: { id: staffId }, select: { email: true, role: true } });
  if (!s) return null;
  return { email: s.email, role: ownerEmails().includes(s.email) ? ("OWNER" as const) : s.role };
}
