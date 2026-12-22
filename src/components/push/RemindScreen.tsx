"use client";

import { useEffect, useRef, useState } from "react";
import { turnOnPush } from "@/app/actions/push";
import { BellIcon, CheckIcon } from "@/components/Icons";
import { accentButton, primaryButton } from "@/components/styles";
import { askAndSubscribe, writePushLocal } from "@/lib/push-client";
import { BlockedSteps } from "./BlockedSteps";

type Screen = "ask" | "working" | "on" | "blocked" | "failed";

/**
 * "Bredda will remind you": a picture, one big "Yes, remind me" and a small "Later". The
 * phone's own permission box only opens after Yes. Full screen, by itself.
 */
export default function RemindScreen({
  publicKey,
  onClose,
}: {
  publicKey: string;
  onClose: (outcome: "on" | "later" | "blocked" | "failed") => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [screen, setScreen] = useState<Screen>("ask");

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    document.documentElement.classList.add("overflow-hidden");
    return () => document.documentElement.classList.remove("overflow-hidden");
  }, []);

  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>("[data-heading]")?.focus({ preventScroll: true });
  }, [screen]);

  async function yes() {
    setScreen("working");
    const result = await askAndSubscribe(publicKey);
    if (result.status === "blocked") return setScreen("blocked");
    if (result.status === "dismissed") return onClose("later");
    if (result.status === "failed") return setScreen("failed");
    const saved = await turnOnPush(result.subscription).catch(() => ({ ok: false as const, error: "" }));
    if (!saved.ok) return setScreen("failed");
    writePushLocal({ wasOn: true });
    setScreen("on");
  }

  const close = () => onClose(screen === "on" ? "on" : screen === "blocked" ? "blocked" : screen === "failed" ? "failed" : "later");

  return (
    <dialog
      ref={dialog}
      aria-label="Bredda will remind you"
      onCancel={(e) => {
        e.preventDefault();
        if (screen !== "working") close();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-ink backdrop:bg-ink/60"
    >
      {(screen === "ask" || screen === "working") && (
        <div className="flex h-full flex-col bg-brand-800 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 text-paper">
          <div className="h-16" />
          <div className="flex min-h-0 flex-1 items-center justify-center py-3">
            <PhoneWithReminder className="h-full max-h-[26rem] w-auto max-w-full drop-shadow-[0_12px_18px_rgb(28_8_2/0.5)]" />
          </div>
          <div className="mx-auto w-full max-w-md">
            <h1 data-heading tabIndex={-1} className="mb-5 text-center text-[2rem] font-extrabold leading-tight tracking-tight outline-none">
              Bredda will remind you
            </h1>
            <button
              type="button"
              onClick={yes}
              disabled={screen === "working"}
              className={`${accentButton} h-16 text-xl`}
            >
              <BellIcon className="h-7 w-7" />
              {screen === "working" ? "Turning on…" : "Yes, remind me"}
            </button>
            <button
              type="button"
              onClick={() => onClose("later")}
              disabled={screen === "working"}
              className="mx-auto mt-2 flex h-12 items-center px-6 text-lg font-bold text-paper-muted underline decoration-2 underline-offset-4 active:text-white disabled:opacity-50"
            >
              Later
            </button>
          </div>
        </div>
      )}

      {screen === "on" && (
        <Result
          heading="Reminders are on"
          text="A message comes to this phone in the morning when an animal needs you."
          onDone={() => onClose("on")}
          picture={<PhoneWithReminder className="h-full max-h-[22rem] w-auto max-w-full" />}
        />
      )}

      {screen === "blocked" && (
        <Result heading="Reminders are blocked on this phone" onDone={() => onClose("blocked")}>
          <BlockedSteps />
        </Result>
      )}

      {screen === "failed" && (
        <Result
          heading="Could not turn on reminders"
          text="Check your internet and try again from Settings."
          onDone={() => onClose("failed")}
        />
      )}
    </dialog>
  );
}

function Result({
  heading,
  text,
  picture,
  children,
  onDone,
}: {
  heading: string;
  text?: string;
  picture?: React.ReactNode;
  children?: React.ReactNode;
  onDone: () => void;
}) {
  return (
    <div className="flex h-full flex-col bg-cream px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
      <div className="h-10" />
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 overflow-y-auto py-2">
        {picture}
        <div className="mx-auto w-full max-w-md">
          <h2 data-heading tabIndex={-1} className="text-balance text-center text-[1.75rem] font-extrabold leading-tight tracking-tight outline-none">
            {heading}
          </h2>
          {text && <p className="mt-3 text-pretty text-center text-xl leading-snug text-muted">{text}</p>}
          {children && <div className="mt-4">{children}</div>}
        </div>
      </div>
      <div className="mx-auto w-full max-w-md pt-3">
        <button type="button" onClick={onDone} className={`${primaryButton} h-16 text-xl`}>
          <CheckIcon className="h-6 w-6" />
          Done
        </button>
      </div>
    </div>
  );
}

/** A phone with a Bredda reminder on its screen. */
function PhoneWithReminder({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 400" className={className} aria-hidden>
      <rect x="20" y="8" width="200" height="384" rx="30" className="fill-ink" />
      <rect x="31" y="19" width="178" height="362" rx="21" className="fill-cream" />
      <rect x="95" y="27" width="50" height="9" rx="4.5" className="fill-ink" />
      {/* the time */}
      <text x="120" y="96" textAnchor="middle" className="fill-ink" style={{ font: "800 44px var(--font-jakarta), sans-serif" }}>
        7:00
      </text>
      {/* the reminder */}
      <g>
        <rect x="40" y="130" width="160" height="92" rx="16" className="fill-white" />
        <rect x="40" y="130" width="160" height="92" rx="16" fill="none" stroke="#e7ddd2" strokeWidth="2" />
        <rect x="52" y="143" width="26" height="26" rx="8" className="fill-brand-800" />
        <path d="M60.5 148.5v15" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
        <circle cx="66" cy="158.5" r="4.8" fill="none" stroke="#fff" strokeWidth="2.8" />
        <text x="86" y="161" className="fill-ink" style={{ font: "800 15px var(--font-jakarta), sans-serif" }}>
          Bredda
        </text>
        <text x="52" y="190" className="fill-ink" style={{ font: "700 14px var(--font-jakarta), sans-serif" }}>
          Check Rosie for heat
        </text>
        <text x="52" y="208" className="fill-ink" style={{ font: "700 14px var(--font-jakarta), sans-serif" }}>
          today
        </text>
      </g>
      {/* a bell, ringing */}
      <g transform="translate(120 290)">
        <circle r="38" className="fill-accent-400" />
        <path
          d="M-14 8h28l-4-6v-10a10 10 0 0 0-20 0v10z"
          className="fill-ink"
          stroke="#22160f"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <circle cy="14" r="4.5" className="fill-ink" />
        <path d="M-24-14q-4 8 0 16M24-14q4 8 0 16" fill="none" stroke="#22160f" strokeWidth="3.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}
