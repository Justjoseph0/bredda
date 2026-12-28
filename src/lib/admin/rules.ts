// Admin rules shared by proxy.ts (which cannot load server-only code) and the admin pages.
// No imports from the app: keep it that way.

export const ADMIN_COOKIE = "bredda_admin";
/** An admin login lasts this long, then Google sign-in again. */
export const ADMIN_SESSION_HOURS = 12;
/** Risky actions (delete an account, message everyone) need a Google sign-in this recent. */
export const REAUTH_MINUTES = 5;

export type StaffRoleValue = "OWNER" | "SUPPORT";

/** Owners named in the ADMIN_OWNER_EMAILS setting (comma separated). Always owners. */
export function ownerEmails(): string[] {
  return (process.env.ADMIN_OWNER_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@"));
}

/** The admin pages, in menu order. `owner`: only owners may open it (and see it in the menu). */
export const ADMIN_PAGES = [
  { href: "/admin", label: "Overview", owner: false },
  { href: "/admin/farmers", label: "Farmers", owner: false },
  { href: "/admin/messages", label: "Messages", owner: false },
  { href: "/admin/reminders", label: "Reminders", owner: false },
  { href: "/admin/animals", label: "Animals", owner: false },
  { href: "/admin/sms", label: "SMS", owner: false },
  { href: "/admin/settings", label: "Settings", owner: true },
  { href: "/admin/history", label: "History", owner: false },
] as const;

/** Whether this role may open this /admin path. */
export function mayOpen(role: StaffRoleValue, pathname: string): boolean {
  const page = [...ADMIN_PAGES]
    .sort((a, b) => b.href.length - a.href.length)
    .find((p) => pathname === p.href || pathname.startsWith(`${p.href}/`));
  return !page?.owner || role === "OWNER";
}
