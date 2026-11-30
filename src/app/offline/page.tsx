import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import { RetryButton } from "@/components/RetryButton";
import { card } from "@/components/styles";

export const metadata: Metadata = {
  title: "No internet · Bredda",
  robots: { index: false },
};

// The service worker shows this page when there is no network. It must not read the
// session or any data: it is fetched once, without cookies, and kept on the phone.
export default function OfflinePage() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-4 pb-10 pt-3">
      <header className="flex h-14 items-center">
        <Logo />
      </header>
      <main className="flex flex-1 flex-col justify-center">
        <div className={`${card} flex flex-col items-center gap-3 px-6 py-10 text-center`}>
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-accent-50 text-accent-700 ring-8 ring-accent-50/50">
            <svg
              viewBox="0 0 24 24"
              className="h-10 w-10"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M2 8.8a15 15 0 0 1 4.2-2.5M22 8.8A15 15 0 0 0 10.6 5M5 12.6a10 10 0 0 1 5.2-2.5M19 12.6a10 10 0 0 0-1.9-1.4M8.5 16.4a5 5 0 0 1 7 0" />
              <circle cx="12" cy="19.6" r=".6" fill="currentColor" />
              <path d="m3 3 18 18" />
            </svg>
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight">No internet connection</h1>
          <p className="max-w-xs text-lg text-muted">
            Bredda needs the internet to show your animals. Check your data or Wi-Fi, then try again.
          </p>
          <p className="max-w-xs text-base font-semibold text-brand-800">Your records are safe. Nothing is lost.</p>
          <div className="mt-3 w-full">
            <RetryButton />
          </div>
        </div>
      </main>
    </div>
  );
}
