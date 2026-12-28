"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LogoMark } from "@/components/Logo";
import { MENU_ICONS } from "./icons";

export type NavItem = { href: string; label: string };

function isCurrent(pathname: string, href: string) {
  // DESIGN PREVIEW: the previews light up the page they stand for.
  const path = pathname.replace(/^\/admin\/preview\/overview$/, "/admin").replace(/^\/admin\/preview\//, "/admin/");
  return href === "/admin" ? path === "/admin" : path === href || path.startsWith(`${href}/`);
}

function Links({ items, pathname }: { items: NavItem[]; pathname: string }) {
  return (
    <ul className="space-y-1">
      {items.map(({ href, label }) => {
        const current = isCurrent(pathname, href);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={current ? "page" : undefined}
              className={`flex h-12 items-center rounded-2xl px-4 text-lg font-bold ${
                current ? "bg-white/15 text-white" : "text-brand-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <span aria-hidden className={`mr-2 h-6 w-1 rounded-full ${current ? "bg-accent-400" : "bg-transparent"}`} />
              <Icon href={href} current={current} />
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Icon({ href, current }: { href: string; current: boolean }) {
  const I = MENU_ICONS[href as keyof typeof MENU_ICONS];
  return I ? <I className={`mr-3 h-5 w-5 shrink-0 ${current ? "text-accent-300" : "text-brand-200"}`} /> : null;
}

function Brand({ small = false }: { small?: boolean }) {
  return (
    <span className={`flex min-w-0 items-center ${small ? "gap-2" : "gap-2.5"}`}>
      <LogoMark className={small ? "h-8 w-8 shrink-0" : "h-9 w-9 shrink-0"} tone="light" />
      <span className={`font-extrabold tracking-tight text-white ${small ? "text-xl" : "text-2xl"}`}>Bredda</span>
      <span className={`shrink-0 rounded-full bg-accent-400 font-extrabold uppercase tracking-wide text-action ${small ? "px-2 py-0.5 text-xs" : "px-2.5 py-0.5 text-sm"}`}>
        Admin
      </span>
    </span>
  );
}

/** Laptop: a menu down the left. Phone: a top bar with a Menu button. */
export function AdminNav({ items, who, signOut }: { items: NavItem[]; who: React.ReactNode; signOut: React.ReactNode }) {
  const pathname = usePathname();
  // The page the menu was opened on: going to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  return (
    <>
      {/* Phone and tablet */}
      <header className="sticky top-0 z-30 bg-brand-950 text-white lg:hidden">
        <div className="flex h-16 items-center justify-between gap-3 px-4">
          <Brand small />
          <button
            type="button"
            aria-expanded={open}
            aria-controls="admin-menu"
            onClick={() => setOpenOn(open ? null : pathname)}
            className="flex h-12 shrink-0 items-center rounded-2xl bg-white/10 px-4 text-lg font-bold active:bg-white/20"
          >
            {open ? "Close" : "Menu"}
          </button>
        </div>
        {open && (
          <nav id="admin-menu" aria-label="Admin" className="border-t border-white/10 px-3 pb-4 pt-3">
            <Links items={items} pathname={pathname} />
            <div className="mt-4 border-t border-white/10 px-1 pt-4">
              {who}
              {signOut}
            </div>
          </nav>
        )}
      </header>

      {/* Laptop */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-brand-950 px-3 py-5 text-white lg:flex">
        <div className="mb-8 px-2">
          <Brand />
        </div>
        <nav aria-label="Admin" className="flex-1">
          <Links items={items} pathname={pathname} />
        </nav>
        <div className="border-t border-white/10 px-2 pt-4">
          {who}
          {signOut}
        </div>
      </aside>
    </>
  );
}
