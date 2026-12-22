// Putting Bredda on the phone's home screen ("installing" it). Browser-only helpers, used by
// the install guide in src/components/install/. Everything is kept on the phone itself
// (localStorage): installing is per phone and per browser, so there is nothing to save
// on the server.

/** Chrome's install box, kept by the script in the root layout until the farmer taps Install. */
export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    __breddaInstall?: InstallPromptEvent | null;
  }
  interface Navigator {
    standalone?: boolean;
    getInstalledRelatedApps?: () => Promise<unknown[]>;
  }
}

/** Fired on window when the install box becomes available (or is used up). */
export const PROMPT_EVENT = "bredda-install-prompt";
export const STORAGE_KEY = "bredda-install";
/** Set by the layout script when the browser reports that Bredda was installed. */
export const INSTALLED_KEY = "bredda-installed";

/**
 * Runs before React, in the root layout, so Chrome's install box is never missed: it can be
 * offered before the page has finished loading. Also remembers when Bredda gets installed.
 */
export const EARLY_SCRIPT = `(function(){
addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__breddaInstall=e;dispatchEvent(new Event("${PROMPT_EVENT}"))});
addEventListener("appinstalled",function(){window.__breddaInstall=null;try{localStorage.setItem("${INSTALLED_KEY}","1")}catch(_){}dispatchEvent(new Event("${PROMPT_EVENT}"))});
})();`;

export function installPrompt(): InstallPromptEvent | null {
  return window.__breddaInstall ?? null;
}

/** True when Bredda is open from the home screen, or the browser said it was installed here. */
export function isInstalled(): boolean {
  if (typeof window === "undefined") return false;
  if (navigator.standalone) return true; // iPhone, opened from the home screen
  if (["standalone", "fullscreen", "minimal-ui", "window-controls-overlay"].some(
    (mode) => window.matchMedia(`(display-mode: ${mode})`).matches,
  )) {
    return true;
  }
  try {
    return localStorage.getItem(INSTALLED_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Chrome on Android can also tell a browser tab that Bredda is already on the home screen
 * (see related_applications in src/app/manifest.ts). Remembered once known.
 */
export async function checkInstalledApp(): Promise<boolean> {
  if (isInstalled()) return true;
  try {
    const apps = (await navigator.getInstalledRelatedApps?.()) ?? [];
    if (apps.length > 0) {
      localStorage.setItem(INSTALLED_KEY, "1");
      return true;
    }
  } catch {
    // Not supported: fine, the other checks still work.
  }
  return false;
}

/**
 * Opens the phone's own install box, if the browser offered one. Must be called straight
 * from a tap. "unavailable": this browser cannot do it, so show the picture steps instead.
 */
export async function nativeInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const prompt = installPrompt();
  if (!prompt) return "unavailable";
  // The box can only be opened once; Chrome offers a new one on a later page load.
  window.__breddaInstall = null;
  try {
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") markInstalled();
    return outcome;
  } catch {
    return "unavailable";
  }
}

export function markInstalled() {
  try {
    localStorage.setItem(INSTALLED_KEY, "1");
  } catch {}
}

// ---- When to show the full-screen guide by itself ----------------------------------------

/** After "Later", wait this long before asking again… */
export const LATER_DAYS = 3;
/** …and stop asking after this many "Later"s: the first time plus 2 more times. */
export const MAX_LATER = 3;

type Schedule = { later: number; nextAt: number };

function readSchedule(): Schedule {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (v && typeof v.later === "number" && typeof v.nextAt === "number") return v;
  } catch {}
  return { later: 0, nextAt: 0 };
}

/** Whether to show the guide now, on its own (the farmer has at least one animal). */
export function guideIsDue(now = Date.now()): boolean {
  if (isInstalled()) return false;
  const s = readSchedule();
  return s.later < MAX_LATER && now >= s.nextAt;
}

/** The guide has not been put off with "Later" 3 times yet (whatever the wait). */
export function guideHasTriesLeft(): boolean {
  return readSchedule().later < MAX_LATER;
}

/** The farmer said "Later" (or closed the guide): ask again in 3 days, at most 2 more times. */
export function remindLater(now = Date.now()) {
  const s = readSchedule();
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ later: s.later + 1, nextAt: now + LATER_DAYS * 864e5 } satisfies Schedule),
    );
  } catch {}
}

// ---- Which phone and browser ------------------------------------------------------------

export type Platform =
  /** Chrome on Android: can open the install box, or follow the Chrome picture steps. */
  | { os: "android"; browser: "chrome" }
  /** Another Android browser or an app's own browser (Facebook…): open Bredda in Chrome first. */
  | { os: "android"; browser: "other" }
  /** Safari on iPhone. newSafari: iOS 26 and later, where Share is behind the ⋯ button. */
  | { os: "ios"; browser: "safari"; newSafari: boolean }
  /** Another iPhone browser or an app's own browser: open Bredda in Safari first. */
  | { os: "ios"; browser: "other" };

// Apps that open links in their own browser, where Bredda cannot be installed.
const IN_APP = /FBAN|FBAV|FB_IAB|FBIOS|FB4A|Instagram|Line\/|Twitter|TikTok|musical_ly|BytedanceWebview|Snapchat|LinkedInApp|Pinterest|; wv\)/i;
const OTHER_ANDROID = /SamsungBrowser|OPR\/|Opera|OPX\/|EdgA|UCBrowser|UCWEB|YaBrowser|Firefox|MiuiBrowser|HeyTapBrowser|VivoBrowser|PhoenixBrowser|Puffin|Silk/i;
const OTHER_IOS = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|YaBrowser|DuckDuckGo|Brave/i;

export function detectPlatform(ua = navigator.userAgent, touchMac = false): Platform {
  const ios = /iPhone|iPad|iPod/.test(ua) || (touchMac && /Macintosh/.test(ua));
  if (ios) {
    // In-app browsers on iPhone have no "Safari/" in their name.
    if (IN_APP.test(ua) || OTHER_IOS.test(ua) || !/Safari\//.test(ua)) return { os: "ios", browser: "other" };
    const version = Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0);
    return { os: "ios", browser: "safari", newSafari: version >= 26 };
  }
  if (/Android/.test(ua)) {
    if (IN_APP.test(ua) || OTHER_ANDROID.test(ua) || !/Chrome\/\d/.test(ua)) {
      return { os: "android", browser: "other" };
    }
    return { os: "android", browser: "chrome" };
  }
  // A computer: Chrome and Edge offer the install box; otherwise the Chrome steps are closest.
  return { os: "android", browser: "chrome" };
}

export function currentPlatform(): Platform {
  return detectPlatform(navigator.userAgent, navigator.maxTouchPoints > 1);
}

/** A link that opens this page in Chrome (Android) or Safari (iPhone, iOS 17 and later). */
export function openInBrowserUrl(os: "android" | "ios"): string {
  const { protocol, host, pathname, search, href } = window.location;
  if (os === "ios") return `x-safari-${href}`;
  const scheme = protocol.replace(":", "");
  return `intent://${host}${pathname}${search}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`;
}
