"use client";

import Link from "next/link";
import { GearIcon, HerdIcon, PlusIcon, SunIcon } from "./Icons";
import { IconOrSpinner, LinkPendingBar } from "./LinkPending";
import { Logo } from "./Logo";
import { NavPending, PendingPage, useNavTarget } from "./NavPending";

export type AppTab = "/today" | "/animals" | "/animals/new" | "/settings";

const tabs = [
  { href: "/today", label: "Today", Icon: SunIcon },
  { href: "/animals", label: "Animals", Icon: HerdIcon },
  { href: "/animals/new", label: "Add", Icon: PlusIcon },
] as const;

/** The tab (or Settings) a screen belongs to. */
function tabOf(pathname: string): AppTab | null {
  if (
    pathname === "/today" ||
    pathname === "/settings" ||
    pathname === "/animals/new"
  )
    return pathname;
  if (pathname === "/animals" || pathname.startsWith("/animals/"))
    return "/animals";
  return null;
}

/** The screen shown: the one just tapped while it loads, else this page's. */
function useCurrentTab(current: AppTab | null): AppTab | null {
  const target = useNavTarget();
  return target ? tabOf(target) : current;
}

/** The tab bar fixed to the bottom of the screen, within thumb reach. */
export function AppNav({ current: page }: { current: AppTab | null }) {
  const current = useCurrentTab(page);
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-nav backdrop-blur"
    >
      <div className="mx-auto grid h-[4.25rem] max-w-md grid-cols-3 px-2">
        {tabs.map(({ href, label, Icon }) => {
          const active = href === current;
          const isAdd = href === "/animals/new";
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-sm font-bold ${
                active ? "text-brand-800" : "text-muted"
              }`}
            >
              <span
                aria-hidden
                className={`absolute inset-x-6 top-0 h-1 rounded-b-full bg-accent-400 transition-opacity ${
                  active ? "opacity-100" : "opacity-0"
                }`}
              />
              <span
                className={`flex h-9 w-14 items-center justify-center rounded-full transition-colors ${
                  isAdd ? "bg-action text-paper" : active ? "bg-brand-50" : ""
                }`}
              >
                <Icon className="h-6 w-6" />
              </span>
              {label}
              <LinkPendingBar />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/**
 * The frame for every logged-in screen: a slim header with the logo and a Settings link,
 * the page, and the bottom tab bar. It holds no data, so it shows instantly while the page loads.
 */
export function AppShell({
  current,
  header = true,
  bell,
  children,
}: {
  current: AppTab | null;
  /** false: no logo row (an animal's page starts with its own Back and Edit row). */
  header?: boolean;
  /** The Messages bell beside Settings (a server component: it shows how many are not read). */
  bell?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <NavPending>
      <Shell current={current} header={header} bell={bell}>
        {children}
      </Shell>
    </NavPending>
  );
}

/** An animal's own page (not Add, not Edit): it has no logo row. */
const isAnimalPage = (path: string) =>
  /^\/animals\/[^/]+$/.test(path) && path !== "/animals/new";

function Shell({
  current: page,
  header,
  bell,
  children,
}: {
  current: AppTab | null;
  header: boolean;
  bell?: React.ReactNode;
  children: React.ReactNode;
}) {
  const onSettings = useCurrentTab(page) === "/settings";
  // While a tapped link loads, the header matches the screen that is coming.
  const target = useNavTarget();
  const showHeader = target ? !isAnimalPage(target) : header;
  return (
    <>
      <div className="mx-auto min-h-dvh max-w-md px-4 pb-32 pt-3">
        {showHeader && (
          <header className="mb-4 flex h-14 items-center justify-between">
            <Link
              href="/today"
              aria-label="Bredda, go to Today"
              className="-ml-1 rounded-xl p-1"
            >
              <Logo />
            </Link>
            <div className="-mr-1 flex items-center gap-1">
              {bell}
              <Link
                href="/settings"
                aria-label="Settings"
                aria-current={onSettings ? "page" : undefined}
                className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors active:bg-black/5 ${
                  onSettings ? "bg-brand-50 text-brand-800" : "text-muted"
                }`}
              >
                <IconOrSpinner>
                  <GearIcon className="h-6 w-6" />
                </IconOrSpinner>
              </Link>
            </div>
          </header>
        )}
        <PendingPage>{children}</PendingPage>
      </div>
      <AppNav current={page} />
    </>
  );
}
