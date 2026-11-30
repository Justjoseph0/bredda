import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Partial Prefetching prefetches each linked page *with* the farmer's data, because every
  // page reads the session cookie. Measured on /animals: one visit caused 6 server renders
  // (with their database queries) instead of 1, and taps were no faster. With it off, links
  // prefetch only the static page frame (headings and "Loading…" placeholders), which is
  // small, cheap, and still shows instantly on tap.
  partialPrefetching: false,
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
