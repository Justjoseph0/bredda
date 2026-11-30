import type { MetadataRoute } from "next";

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
    background_color: "#f7f4ec",
    theme_color: "#0b4a31",
    lang: "en",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
