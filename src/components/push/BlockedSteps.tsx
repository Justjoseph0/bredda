"use client";

import { useSyncExternalStore } from "react";
import { currentPlatform, isInstalled } from "@/lib/install";

type Where = "ios" | "android-app" | "android-browser";

function where(): Where {
  if (currentPlatform().os === "ios") return "ios";
  return isInstalled() ? "android-app" : "android-browser";
}

type Pic = "address" | "permissions" | "bell" | "allow" | "hold" | "info" | "switch" | "settings" | "bredda";

const STEPS: Record<Where, { text: string; pic: Pic }[]> = {
  ios: [
    { text: "Open Settings", pic: "settings" },
    { text: "Tap Notifications", pic: "bell" },
    { text: "Tap Bredda", pic: "bredda" },
    { text: "Turn on Allow", pic: "switch" },
  ],
  "android-app": [
    { text: "Hold the Bredda icon", pic: "hold" },
    { text: "Tap App info", pic: "info" },
    { text: "Tap Notifications", pic: "bell" },
    { text: "Turn them on", pic: "switch" },
  ],
  "android-browser": [
    { text: "Tap the icon by the web address", pic: "address" },
    { text: "Tap Permissions", pic: "permissions" },
    { text: "Tap Notifications", pic: "bell" },
    { text: "Tap Allow", pic: "allow" },
  ],
};

/** How to turn reminders back on after "Block", for this phone: big numbered steps with a picture each. */
export function BlockedSteps() {
  const place = useSyncExternalStore(
    () => () => {},
    where,
    () => "android-browser" as const,
  );
  return (
    <ol className="space-y-2">
      {STEPS[place].map((step, i) => (
        <li key={step.text} className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2 text-lg font-bold shadow-card ring-1 ring-black/[0.03]">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-800 text-lg font-extrabold text-paper">
            {i + 1}
          </span>
          <span className="min-w-0 flex-1 leading-snug">{step.text}</span>
          <StepPicture pic={step.pic} />
        </li>
      ))}
    </ol>
  );
}

// ---- The pictures: 64 × 64, drawn in code like the install guide (a yellow ring shows where to tap)

function Ring({ x, y, r = 13 }: { x: number; y: number; r?: number }) {
  return <circle cx={x} cy={y} r={r} fill="none" className="stroke-accent-400" strokeWidth="4" />;
}

function BreddaIcon({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 40})`}>
      <rect width="40" height="40" rx="11" className="fill-brand-800" />
      <path d="M13 8.5v23" className="stroke-white" strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="21.5" cy="23" r="7.4" fill="none" className="stroke-white" strokeWidth="4.2" />
      <circle cx="21.5" cy="23" r="2.6" className="fill-accent-400" />
    </g>
  );
}

function Bell({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill="none" className="stroke-ink" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M-7 5v-5a7 7 0 0 1 14 0v5l2 2.5h-18z" />
      <path d="M-2.5 10.5a2.6 2.6 0 0 0 5 0" />
    </g>
  );
}

function Switch({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-15" y="-9" width="30" height="18" rx="9" className="fill-brand-700" />
      <circle cx="6" r="6.5" className="fill-white" />
    </g>
  );
}

/** A settings list row, the tapped one with a light background. */
function Row({ y, on, children }: { y: number; on?: boolean; children?: React.ReactNode }) {
  return (
    <g>
      <rect x="6" y={y} width="52" height="16" rx="4" className={on ? "fill-accent-100" : "fill-white"} />
      {children}
      <rect x={on ? 26 : 12} y={y + 6} width={on ? 26 : 34} height="4" rx="2" className="fill-stone-300" />
    </g>
  );
}

function StepPicture({ pic }: { pic: Pic }) {
  return (
    <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0" aria-hidden>
      <rect width="64" height="64" rx="14" className="fill-cream" />
      {pic === "address" && (
        <g>
          <rect x="4" y="22" width="56" height="20" rx="10" className="fill-white stroke-line" strokeWidth="1.5" />
          {/* the "site settings" icon: two sliders */}
          <g className="stroke-ink" strokeWidth="2" strokeLinecap="round">
            <path d="M12 28.5h8M12 35.5h8" />
          </g>
          <circle cx="17" cy="28.5" r="2" className="fill-white stroke-ink" strokeWidth="1.8" />
          <circle cx="14.5" cy="35.5" r="2" className="fill-white stroke-ink" strokeWidth="1.8" />
          <rect x="26" y="30" width="28" height="4" rx="2" className="fill-stone-300" />
          <Ring x={16} y={32} />
        </g>
      )}
      {pic === "permissions" && (
        <g>
          <Row y={9} />
          <Row y={28} on>
            {/* a key */}
            <g className="stroke-ink" strokeWidth="2" fill="none" strokeLinecap="round">
              <circle cx="15" cy="36" r="3.2" />
              <path d="M18 36h5M21 36v2.5" />
            </g>
          </Row>
          <Row y={47} />
          <Ring x={17} y={36} r={11} />
        </g>
      )}
      {pic === "bell" && (
        <g>
          <Row y={9} />
          <Row y={28} on>
            <Bell x={16} y={35} s={0.7} />
          </Row>
          <Row y={47} />
          <Ring x={17} y={36} r={11} />
        </g>
      )}
      {pic === "allow" && (
        <g>
          <rect x="6" y="14" width="52" height="16" rx="4" className="fill-accent-100" />
          <circle cx="15" cy="22" r="5" className="fill-white stroke-brand-800" strokeWidth="2" />
          <circle cx="15" cy="22" r="2.6" className="fill-brand-800" />
          <rect x="25" y="20" width="26" height="4" rx="2" className="fill-ink" />
          <rect x="6" y="36" width="52" height="16" rx="4" className="fill-white" />
          <circle cx="15" cy="44" r="5" className="fill-white stroke-stone-300" strokeWidth="2" />
          <rect x="25" y="42" width="20" height="4" rx="2" className="fill-stone-300" />
          <Ring x={15} y={22} r={10} />
        </g>
      )}
      {pic === "hold" && (
        <g>
          <BreddaIcon x={18} y={14} size={28} />
          <Ring x={32} y={28} r={19} />
          {/* a fingertip pressing */}
          <ellipse cx="40" cy="46" rx="7" ry="9" className="fill-paper-muted stroke-ink" strokeWidth="1.8" />
        </g>
      )}
      {pic === "info" && (
        <g>
          <circle cx="32" cy="32" r="15" className="fill-white stroke-ink" strokeWidth="2.6" />
          <circle cx="32" cy="25" r="2.2" className="fill-ink" />
          <path d="M32 30.5v10" className="stroke-ink" strokeWidth="3" strokeLinecap="round" />
          <Ring x={32} y={32} r={21} />
        </g>
      )}
      {pic === "switch" && (
        <g>
          <rect x="6" y="23" width="52" height="18" rx="5" className="fill-white" />
          <rect x="11" y="30" width="18" height="4" rx="2" className="fill-stone-300" />
          <Switch x={43} y={32} />
          <Ring x={43} y={32} r={16} />
        </g>
      )}
      {pic === "settings" && (
        <g>
          <rect x="16" y="16" width="32" height="32" rx="9" className="fill-stone-300" />
          <g transform="translate(32 32)" className="stroke-ink" strokeWidth="2.4" fill="none">
            <circle r="6" />
            <path d="M0-11v3M0 8v3M-11 0h3M8 0h3M-7.8-7.8l2.1 2.1M5.7 5.7l2.1 2.1M-7.8 7.8l2.1-2.1M5.7-5.7l2.1-2.1" strokeLinecap="round" />
          </g>
          <Ring x={32} y={32} r={21} />
        </g>
      )}
      {pic === "bredda" && (
        <g>
          <Row y={9} />
          <rect x="6" y="28" width="52" height="16" rx="4" className="fill-accent-100" />
          <BreddaIcon x={10} y={30} size={12} />
          <rect x="26" y="34" width="26" height="4" rx="2" className="fill-ink" />
          <Row y={47} />
          <Ring x={16} y={36} r={11} />
        </g>
      )}
    </svg>
  );
}
