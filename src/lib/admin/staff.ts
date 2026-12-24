import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { ADMIN_COOKIE, ADMIN_SESSION_HOURS, REAUTH_MINUTES, mayOpen, ownerEmails, type StaffRoleValue } from "./rules";

// Who is signed in to /admin, checked on the server for every page and every action.
// Everyone else gets "not found", never a hint that the admin exists.

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export type CurrentStaff = {
  staffId: string;
  sessionId: string;
  email: string;
  role: StaffRoleValue;
  /** Signed in again with Google within REAUTH_MINUTES: may delete accounts or message everyone. */
  freshSignIn: boolean;
};

export const adminCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: ADMIN_SESSION_HOURS * 3600,
};

/** The signed-in staff member, or null. Reads the request: render inside <Suspense>. */
export const getStaff = cache(async (): Promise<CurrentStaff | null> => {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const session = await prisma.adminSession.findUnique({
    where: { tokenHash: sha256(token) },
    select: { id: true, expiresAt: true, reauthAt: true, staff: { select: { id: true, email: true, role: true, removedAt: true } } },
  });
  if (!session || session.expiresAt <= new Date() || session.staff.removedAt) return null;
  const role: StaffRoleValue = ownerEmails().includes(session.staff.email) ? "OWNER" : session.staff.role;
  return {
    staffId: session.staff.id,
    sessionId: session.id,
    email: session.staff.email,
    role,
    freshSignIn: !!session.reauthAt && Date.now() - session.reauthAt.getTime() < REAUTH_MINUTES * 60_000,
  };
});

/**
 * The signed-in staff member, or "not found". `owner`: owners only. `path`: the page being shown,
 * checked against the menu's rules too. Use on every admin page and in every admin action.
 */
export async function requireStaff({ owner = false, path }: { owner?: boolean; path?: string } = {}): Promise<CurrentStaff> {
  const staff = await getStaff();
  if (!staff) notFound();
  if (owner && staff.role !== "OWNER") notFound();
  if (path && !mayOpen(staff.role, path)) notFound();
  return staff;
}

/**
 * Google signed someone in for /admin: allowed only for owners in ADMIN_OWNER_EMAILS and staff the
 * owner added (not removed). The first sign-in saves Google's ID; later ones must match it, so a
 * reused or renamed email cannot get in. Returns the staff id, or null.
 */
export async function allowStaff(sub: string, email: string): Promise<string | null> {
  const isOwner = ownerEmails().includes(email);
  let staff = await prisma.staff.findUnique({ where: { email }, select: { id: true, googleSub: true, removedAt: true } });
  if (!staff && isOwner) {
    staff = await prisma.staff.create({
      data: { email, role: "OWNER", addedByEmail: "ADMIN_OWNER_EMAILS setting" },
      select: { id: true, googleSub: true, removedAt: true },
    });
  }
  if (!staff || (staff.removedAt && !isOwner)) return null;
  if (staff.googleSub && staff.googleSub !== sub) return null;
  if (!staff.googleSub || (staff.removedAt && isOwner)) {
    try {
      await prisma.staff.update({ where: { id: staff.id }, data: { googleSub: sub, removedAt: null } });
    } catch {
      return null; // this Google account is already someone else's staff login
    }
  }
  return staff.id;
}

/** Starts an admin login (its own cookie). Call only from a Route Handler or Server Action. */
export async function createAdminSession(staffId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  await prisma.adminSession.create({
    data: { staffId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ADMIN_SESSION_HOURS * 3600_000), reauthAt: new Date() },
  });
  (await cookies()).set(ADMIN_COOKIE, token, adminCookieOptions);
}

/** Ends this admin login. */
export async function endAdminSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE)?.value;
  if (token) await prisma.adminSession.deleteMany({ where: { tokenHash: sha256(token) } });
  store.delete(ADMIN_COOKIE);
}

/** The address that asks Google to sign this person in again, then comes back to `back`. */
export function reauthHref(back: string): string {
  return `/api/admin/google/start?step=reauth&back=${encodeURIComponent(safeBack(back))}`;
}

/** Only admin pages are allowed as a place to go back to. */
export function safeBack(back: string | null | undefined): string {
  return back && /^\/admin(\/[A-Za-z0-9/_?=&%-]*)?$/.test(back) && !back.includes("//") ? back : "/admin";
}

// ---- History ----

/** "0803 ••• 4567": enough to recognise a farmer, not the whole number. */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const local = phone.replace(/^\+234/, "0");
  return local.length >= 8 ? `${local.slice(0, 4)} ••• ${local.slice(-4)}` : "•••";
}
/** "jo•••@gmail.com". */
export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const [name, domain] = email.split("@");
  return `${name.slice(0, 2)}•••@${domain ?? ""}`;
}

/** Adds a line to the History. It can never be changed or deleted afterwards. */
export async function audit(
  staff: Pick<CurrentStaff, "email" | "role">,
  action: string,
  about: { farmerId?: string | null; farmerLabel?: string | null; details?: string | null } = {},
): Promise<void> {
  await prisma.adminAudit.create({
    data: {
      staffEmail: staff.email,
      staffRole: staff.role,
      action,
      farmerId: about.farmerId ?? null,
      farmerLabel: about.farmerLabel ?? null,
      details: about.details?.slice(0, 500) ?? null,
    },
  });
}
