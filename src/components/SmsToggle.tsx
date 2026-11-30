"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setReminderSms } from "@/app/actions/settings";
import { MessageIcon } from "./Icons";

/** A big on/off switch for the morning reminder SMS. The whole row is the tap target. */
export function SmsToggle({ enabled, phone }: { enabled: boolean; phone: string }) {
  const [on, setOn] = useOptimistic(enabled);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !on;
    setError(null);
    setSaved(false);
    startTransition(async () => {
      setOn(next);
      const result = await setReminderSms(next).catch(() => ({
        ok: false as const,
        error: "Could not save. Check your internet and try again.",
      }));
      if (result.ok) setSaved(true);
      else setError(result.error);
    });
  }

  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="sms-label"
        aria-describedby="sms-help"
        onClick={toggle}
        disabled={pending}
        className="flex w-full items-center gap-4 rounded-2xl p-1 text-left disabled:cursor-wait"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-100 text-accent-900">
          <MessageIcon />
        </span>
        <span className="min-w-0 flex-1">
          <span id="sms-label" className="block text-lg font-extrabold">
            SMS reminders
          </span>
          <span className="block text-base font-semibold text-muted">{on ? "On" : "Off"}</span>
        </span>
        {/* The switch itself: 64 × 36, easy to see and hit. */}
        <span
          aria-hidden
          className={`relative h-9 w-16 shrink-0 rounded-full transition-colors ${on ? "bg-brand-700" : "bg-stone-300"}`}
        >
          <span
            className={`absolute left-1 top-1 h-7 w-7 rounded-full bg-white shadow-md transition-transform ${
              on ? "translate-x-7" : ""
            }`}
          />
        </span>
      </button>

      <p id="sms-help" className="mt-3 text-base text-muted">
        {on
          ? `We send one text to ${phone} every morning an animal needs you.`
          : "You will not get reminder texts."}
      </p>
      <p role="status" className="mt-2 min-h-7 text-base font-bold">
        {pending ? (
          <span className="text-muted">Saving…</span>
        ) : error ? (
          <span className="text-red-800">{error}</span>
        ) : saved ? (
          <span className="text-brand-800">{on ? "Saved. Texts are on." : "Saved. Texts are off."}</span>
        ) : null}
      </p>
    </div>
  );
}
