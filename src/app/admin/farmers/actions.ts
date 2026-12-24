"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { deleteAccountIn } from "@/lib/account-delete";
import { NOTE_MAX, NOTE_MIN, farmerLabel } from "@/lib/admin/farmers";
import { audit, requireStaff } from "@/lib/admin/staff";

// What staff can do for one farmer. Every action checks the staff login and role on the server
// and is written to the History. Never a PIN: unlocking only lets the farmer try again or use
// "Forgot PIN".

async function farmerFor(formData: FormData) {
  const id = String(formData.get("farmerId") ?? "");
  const user = id
    ? await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, phone: true, googleEmail: true, blockedAt: true } })
    : null;
  if (!user) redirect("/admin/farmers?done=missing");
  return user;
}

/** A short note typed by staff (a reason), or null when too short. */
function note(formData: FormData, name: string): string | null {
  const text = String(formData.get(name) ?? "").replace(/\s+/g, " ").trim().slice(0, NOTE_MAX);
  return text.length >= NOTE_MIN ? text : null;
}

const back = (id: string, query: string) => redirect(`/admin/farmers/${id}?${query}`);

export async function unlockPin(formData: FormData): Promise<void> {
  const staff = await requireStaff({ path: "/admin/farmers" });
  const f = await farmerFor(formData);
  await prisma.$transaction([
    prisma.user.update({ where: { id: f.id }, data: { failedPinAttempts: 0, lockedUntil: null }, select: { id: true } }),
    ...(f.phone ? [prisma.rateLimit.deleteMany({ where: { key: `login-fail:phone:${f.phone}` } })] : []),
  ]);
  await audit(staff, "unlocked_pin", { farmerId: f.id, farmerLabel: farmerLabel(f) });
  back(f.id, "done=unlocked");
}

export async function logOutPhones(formData: FormData): Promise<void> {
  const staff = await requireStaff({ path: "/admin/farmers" });
  const f = await farmerFor(formData);
  // Ending a login removes the phones for reminders that belong to it (onDelete: Cascade).
  const { count } = await prisma.session.deleteMany({ where: { userId: f.id } });
  await audit(staff, "logged_out_phones", { farmerId: f.id, farmerLabel: farmerLabel(f), details: `${count} ${count === 1 ? "login" : "logins"} ended` });
  back(f.id, "done=logged-out");
}

export async function blockFarmer(formData: FormData): Promise<void> {
  const staff = await requireStaff({ path: "/admin/farmers" });
  const f = await farmerFor(formData);
  const reason = note(formData, "reason");
  if (!reason) back(f.id, "confirm=block&error=reason");
  if (f.blockedAt) back(f.id, "done=blocked");
  const [, ended] = await prisma.$transaction([
    prisma.user.update({ where: { id: f.id }, data: { blockedAt: new Date(), blockedReason: reason }, select: { id: true } }),
    prisma.session.deleteMany({ where: { userId: f.id } }),
  ]);
  await audit(staff, "blocked", {
    farmerId: f.id,
    farmerLabel: farmerLabel(f),
    details: `${reason} (${ended.count} ${ended.count === 1 ? "login" : "logins"} ended)`,
  });
  back(f.id, "done=blocked");
}

export async function unblockFarmer(formData: FormData): Promise<void> {
  const staff = await requireStaff({ path: "/admin/farmers" });
  const f = await farmerFor(formData);
  await prisma.user.update({ where: { id: f.id }, data: { blockedAt: null, blockedReason: null }, select: { id: true } });
  await audit(staff, "unblocked", { farmerId: f.id, farmerLabel: farmerLabel(f) });
  back(f.id, "done=unblocked");
}

/**
 * Owners only, after signing in again with Google in the last few minutes, with DELETE typed.
 * Support staff are refused here even if they reach this action some other way, and the try is
 * written to the History.
 */
export async function deleteFarmer(formData: FormData): Promise<void> {
  const staff = await requireStaff({ path: "/admin/farmers" });
  const f = await farmerFor(formData);
  const label = farmerLabel(f);
  if (staff.role !== "OWNER") {
    await audit(staff, "refused_delete", { farmerId: f.id, farmerLabel: label, details: "Only owners can delete accounts" });
    back(f.id, "error=owner-only");
  }
  if (!staff.freshSignIn) back(f.id, "confirm=delete&error=sign-in");
  const asked = note(formData, "asked");
  if (!asked) back(f.id, "confirm=delete&error=asked");
  if (String(formData.get("typed") ?? "").trim() !== "DELETE") back(f.id, "confirm=delete&error=typed");
  const sms = await prisma.$transaction((tx) => deleteAccountIn(tx, { userId: f.id, phone: f.phone }));
  await audit(staff, "deleted_account", { farmerId: f.id, farmerLabel: label, details: `How they asked: ${asked}. ${sms} SMS records deleted too` });
  redirect("/admin/farmers?done=deleted");
}
