"use client";

import { useEffect } from "react";

/**
 * Registers the service worker (public/sw.js) in production builds only. In `next dev` it
 * removes any worker left over from a production run, so cached files never get in the way
 * of hot reloading.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "production") {
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
      return;
    }

    const register = () => {
      navigator.serviceWorker
        .register(`/sw.js?v=${process.env.BREDDA_BUILD_ID}`, { scope: "/", updateViaCache: "none" })
        .catch(() => {
          // Without a service worker the app still works; it just isn't cached or installable.
        });
    };
    // Wait until the page has finished loading, so the worker never competes with it
    // for a slow connection.
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  return null;
}
