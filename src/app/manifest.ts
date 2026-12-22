import type { MetadataRoute } from "next";
import { CREAM, LATERITE } from "@/lib/brand-colors";

// Makes Bredda installable ("Add to Home screen" / "Install app" in Chrome on Android).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Bredda",
    short_name: "Bredda",
    description: "Breeding records and reminders for your pigs, goats, sheep, cattle and rabbits.",
    start_url: "/today",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: CREAM,
    theme_color: LATERITE,
    lang: "en",
    // Lets a Chrome tab ask whether Bredda is already on this phone, so the install guide
    // is never shown to farmers who have it (src/lib/install.ts).
    related_applications: [{ platform: "webapp", url: "/manifest.webmanifest" }],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
