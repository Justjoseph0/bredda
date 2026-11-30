import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Partial Prefetching prefetches each linked page *with* the farmer's data, because every
  // page reads the session cookie. Measured on /animals: one visit caused 6 server renders
  // (with their database queries) instead of 1, and taps were no faster. With it off, links
  // prefetch only the static page frame (headings and "Loading…" placeholders), which is
  // small, cheap, and still shows instantly on tap.
  partialPrefetching: false,
  env: {
    // Changes on every build, so phones install a fresh service worker after each deploy
    // (see src/components/ServiceWorker.tsx and public/sw.js).
    BREDDA_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? Date.now().toString(36),
  },
  async headers() {
    return [
      {
        // Always check for a new service worker; never serve an old one from a cache.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
