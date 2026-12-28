"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setBirthAlarm } from "@/app/actions/settings";
import { sendTestAlarm } from "@/app/actions/push";
import { currentSubscription } from "@/lib/push-client";
import { secondaryButton } from "./styles";
import { BellIcon } from "./Icons";

/** On/off for the birth alarm, like the SMS switch: the whole row is the tap target. */
export function BirthAlarmToggle({ enabled }: { enabled: boolean }) {
  const [on, setOn] = useOptimistic(enabled);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const [test, setTest] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [testing, startTest] = useTransition();

  /** One test alarm to this phone, 10 seconds later (the server waits). */
  function sendTest() {
    setTest(null);
    startTest(async () => {
      const sub = await currentSubscription().catch(() => null);
      const r = await sendTestAlarm(sub?.endpoint ?? null).catch(() => ({ ok: false as const, error: "Could not send. Check your internet and try again." }));
      setTest(r.ok ? { tone: "ok", text: "Lock your phone now. It will ring in 10 seconds." } : { tone: "error", text: r.error });
    });
  }

  function toggle() {
    const next = !on;
    setError(null);
    setSaved(false);
    startTransition(async () => {
      setOn(next);
      const result = await setBirthAlarm(next).catch(() => ({ ok: false as const, error: "Could not save. Check your internet and try again." }));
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
        aria-labelledby="alarm-label"
        aria-describedby="alarm-help"
        onClick={toggle}
        disabled={pending}
        className="flex w-full items-center gap-4 rounded-2xl p-1 text-left disabled:cursor-wait"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-900">
          <BellIcon />
        </span>
        <span className="min-w-0 flex-1">
          <span id="alarm-label" className="block text-lg font-extrabold">
            Birth alarm
          </span>
          <span className="block text-base font-semibold text-muted">{on ? "On" : "Off"}</span>
        </span>
        <span aria-hidden className={`relative h-9 w-16 shrink-0 rounded-full transition-colors ${on ? "bg-brand-700" : "bg-stone-300"}`}>
          <span className={`absolute left-1 top-1 h-7 w-7 rounded-full bg-white shadow-md transition-transform ${on ? "translate-x-7" : ""}`} />
        </span>
      </button>
      <p id="alarm-help" className="mt-3 text-base text-muted">
        {on
          ? "Around a birth, your phone reminds you 3 times a day: 7am, about 1pm and 6pm. It stops for the day when you answer. Phone reminders must be on."
          : "Around a birth you get only the usual 7am and 6pm reminders."}
      </p>
      {on && (
        <div className="mt-3">
          <button type="button" onClick={sendTest} disabled={testing} className={secondaryButton}>
            {testing ? "Sending…" : "Send me a test alarm"}
          </button>
          {test && (
            <p role="status" aria-live="polite" className={`mt-2 text-lg font-bold ${test.tone === "ok" ? "text-brand-800" : "text-red-800"}`}>
              {test.text}
            </p>
          )}
        </div>
      )}
      <p role="status" className="mt-2 min-h-7 text-base font-bold">
        {pending ? (
          <span className="text-muted">Saving…</span>
        ) : error ? (
          <span className="text-red-800">{error}</span>
        ) : saved ? (
          <span className="text-brand-800">{on ? "Saved. The birth alarm is on." : "Saved. The birth alarm is off."}</span>
        ) : null}
      </p>
    </div>
  );
}
