import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/AdminNav";
import { ADMIN_PAGES } from "@/lib/admin/rules";
import { requireStaff } from "@/lib/admin/staff";
import { adminSignOut } from "./actions";

export const metadata: Metadata = { title: "Admin · Bredda", robots: { index: false, follow: false } };

// Pages not built yet stay out of the menu.
// Pages not built yet stay out of the menu.
const READY = new Set<string>(["/admin", "/admin/farmers", "/admin/messages", "/admin/history"]);

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-paper lg:flex">
      {/* A dark column the full height of the page; the menu inside it stays on screen. */}
      <div className="contents lg:block lg:w-64 lg:shrink-0 lg:bg-brand-950">
        <Suspense fallback={<div className="h-16 bg-brand-950 lg:h-dvh lg:w-64" />}>
          <Frame />
        </Suspense>
      </div>
      <div className="min-w-0 flex-1">
        <main className="mx-auto w-full max-w-[1600px] px-4 py-6 lg:px-8 lg:py-8 2xl:px-10">{children}</main>
      </div>
    </div>
  );
}

async function Frame() {
  const staff = await requireStaff();
  const items = ADMIN_PAGES.filter((p) => READY.has(p.href) && (!p.owner || staff.role === "OWNER")).map(({ href, label }) => ({ href, label }));
  return (
    <AdminNav
      items={items}
      who={
        <p className="mb-3 break-words text-base text-brand-100">
          <span className="block font-bold text-white">{staff.email}</span>
          {staff.role === "OWNER" ? "Owner" : "Support"}
        </p>
      }
      signOut={
        <form action={adminSignOut}>
          <button type="submit" className="flex h-12 w-full items-center justify-center rounded-2xl bg-white/10 text-lg font-bold active:bg-white/20">
            Sign out
          </button>
        </form>
      }
    />
  );
}
