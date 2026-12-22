import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { ServiceWorker } from "@/components/ServiceWorker";
import { LATERITE } from "@/lib/brand-colors";
import "./globals.css";

// Plus Jakarta Sans, Latin letters only (27 KB), served from our own domain: no extra
// connection to a font service on a slow network.
const jakarta = localFont({
  src: "./fonts/PlusJakartaSans-latin.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  title: "Bredda",
  description: "Breeding records and reminders for your pigs, goats, sheep, cattle and rabbits.",
  applicationName: "Bredda",
  appleWebApp: { capable: true, title: "Bredda", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: LATERITE,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
