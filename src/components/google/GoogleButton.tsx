"use client";

import { useState, useSyncExternalStore } from "react";
import { secondaryButton } from "../styles";

// The "Continue with Google" button, or, inside WhatsApp, Facebook and other apps' own browsers
// (which Google refuses), a note to open Bredda in Chrome or Safari instead.

const IN_APP = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|WhatsApp|Line\/|Snapchat|musical_ly|TikTok|Twitter|; wv\)/i;

export function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="h-6 w-6 shrink-0">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/** Which kind of in-app browser this is (null on the server and in normal browsers). */
function inAppKind(): "android" | "ios" | null {
  const ua = navigator.userAgent;
  if (!IN_APP.test(ua)) return null;
  return /Android/i.test(ua) ? "android" : "ios";
}
const never = () => () => {};
function useInAppBrowser(): "android" | "ios" | null {
  return useSyncExternalStore(never, inAppKind, () => null);
}

const googleButton = `${secondaryButton} border-line text-ink`;

/** On the login and sign-up pages: a link to /api/auth/google/start. */
export function GoogleLink() {
  const inApp = useInAppBrowser();
  if (inApp) return <OpenInBrowser kind={inApp} />;
  return (
    <a href="/api/auth/google/start" className={googleButton}>
      <GoogleMark />
      Continue with Google
    </a>
  );
}

/** In Settings: submits the form with the PIN, then the server sends the farmer to Google. */
export function GoogleSubmit({ pending }: { pending: boolean }) {
  const inApp = useInAppBrowser();
  if (inApp) return <OpenInBrowser kind={inApp} />;
  return (
    <button type="submit" disabled={pending} className={googleButton}>
      <GoogleMark />
      {pending ? "Opening Google…" : "Continue with Google"}
    </button>
  );
}

function OpenInBrowser({ kind }: { kind: "android" | "ios" }) {
  const [copied, setCopied] = useState(false);
  const here = typeof window === "undefined" ? "" : window.location.href.split("?")[0];
  return (
    <div className="space-y-3 rounded-2xl border-2 border-line bg-paper p-4" data-testid="google-in-app">
      <p className="text-lg font-medium">
        Google sign-in does not work inside WhatsApp or Facebook. Open Bredda in {kind === "android" ? "Chrome" : "Safari"} to use it.
      </p>
      {kind === "android" ? (
        <a
          href={`intent://${here.replace(/^https?:\/\//, "")}#Intent;scheme=https;package=com.android.chrome;end`}
          className={googleButton}
        >
          Open in Chrome
        </a>
      ) : (
        <button
          type="button"
          className={googleButton}
          onClick={() => navigator.clipboard?.writeText(here).then(() => setCopied(true), () => {})}
        >
          {copied ? "Link copied: paste it in Safari" : "Copy link"}
        </button>
      )}
    </div>
  );
}

/** "or", between the phone form and Google. */
export function OrLine() {
  return (
    <div className="my-6 flex items-center gap-3 text-base font-bold uppercase tracking-wide text-muted" aria-hidden="true">
      <span className="h-px flex-1 bg-line" />
      or
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}
