"use server";

import { redirect } from "next/navigation";
import { audit, endAdminSession, requireStaff } from "@/lib/admin/staff";

/** Ends this admin login (the farmer app is not touched). */
export async function adminSignOut(): Promise<void> {
  const staff = await requireStaff();
  await audit(staff, "signed_out");
  await endAdminSession();
  redirect("/");
}
