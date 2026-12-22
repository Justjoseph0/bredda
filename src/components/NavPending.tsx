"use client";

import { usePathname } from "next/navigation";
import { Suspense, createContext, useContext, useEffect, useState } from "react";
import { loadingScreen } from "./PageLoading";

// Makes the app switch screens the moment a link is tapped. Without this the old screen stays
// until the server's first answer arrives: seconds on a slow network when the page was not
// fetched ahead. The new screen shows in grey (PageLoading), then the page fills it in.

const Target = createContext<string | null>(null);

/** Where the farmer just tapped to go, while that screen is on its way. */
export function useNavTarget(): string | null {
  return useContext(Target);
}

export function NavPending({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // Next.js links cancel the browser's own navigation and load the page themselves. Only
      // those are followed here: not new tabs, downloads or links to other sites.
      if (!e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      // The path as it was when tapped: a link's icon may already have turned into a spinner.
      const link = e.composedPath().find((n): n is HTMLAnchorElement => n instanceof HTMLAnchorElement && n.hasAttribute("href"));
      if (!link || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      if (loadingScreen(url.pathname)) setTarget(url.pathname);
    };
    const onBack = () => setTarget(null);
    window.addEventListener("click", onClick);
    window.addEventListener("popstate", onBack);
    return () => {
      window.removeEventListener("click", onClick);
      window.removeEventListener("popstate", onBack);
      // Next.js keeps the screen just left, hidden, for the back button. Forget the tap, so
      // coming back to it never shows another screen's grey version.
      setTarget(null);
    };
  }, []);

  return (
    <Target value={target}>
      {/* Reading the address needs its own Suspense, so the frame can still be built ahead. */}
      <Suspense fallback={null}>
        <ClearOnArrival target={target} clear={() => setTarget(null)} />
      </Suspense>
      {children}
    </Target>
  );
}

/** Stops showing the grey screen once the new screen's address is reached. */
function ClearOnArrival({ target, clear }: { target: string | null; clear: () => void }) {
  const pathname = usePathname();
  useEffect(() => {
    if (target && target === pathname) clear();
  }, [target, pathname, clear]);
  return null;
}

/** The page, or the grey version of the screen just tapped. The page stays mounted, hidden. */
export function PendingPage({ children }: { children: React.ReactNode }) {
  const target = useNavTarget();
  const loading = target ? loadingScreen(target) : null;
  return (
    <>
      {loading && <main>{loading}</main>}
      <div hidden={Boolean(loading)}>{children}</div>
    </>
  );
}
