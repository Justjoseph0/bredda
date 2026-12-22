"use client";

import { useState, useTransition } from "react";
import { logBreedingEvent } from "@/app/actions/breeding";
import { EVENT_LABELS, type EventTypeValue } from "@/lib/breeding";
import { CROSSING_SAVED_EVENT } from "@/lib/push-client";
import { CheckIcon } from "./Icons";
import { errorBox, primaryButton, quietButton, textInput } from "./styles";

export type MaleOption = { id: string; label: string };

type Props = {
  animalId: string;
  animalLabel: string;
  /** Which buttons to show. The list shows two, the animal page shows all five. */
  types: readonly EventTypeValue[];
  /** Males of the same kind, for "Served". */
  males: MaleOption[];
  /** Today in Nigeria, YYYY-MM-DD. */
  today: string;
};

const choiceButton =
  "flex min-h-14 items-center justify-center rounded-2xl border-2 border-brand-200 bg-brand-50 px-3 py-2 text-center text-lg font-bold leading-tight text-brand-900 transition-[background-color,transform] active:scale-[0.97] active:bg-brand-100";

// Tap a button, then tap Save: two taps to record an event dated today.
export function EventLogger({ animalId, animalLabel, types, males, today }: Props) {
  const [open, setOpen] = useState<EventTypeValue | null>(null);
  const [date, setDate] = useState(today);
  const [sireId, setSireId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function choose(type: EventTypeValue) {
    setOpen(type);
    setDate(today);
    setSireId("");
    setError(null);
    setSaved(null);
  }

  function save() {
    if (!open) return;
    const type = open;
    startTransition(async () => {
      const result = await logBreedingEvent({
        animalId,
        type,
        date,
        sireId: type === "SERVED" && sireId ? sireId : null,
      });
      if (result.ok) {
        setOpen(null);
        setSaved(`Saved: ${EVENT_LABELS[type]}.`);
        // A crossing is the moment to offer phone reminders (src/components/push/PushPrompt.tsx).
        if (type === "SERVED") window.dispatchEvent(new Event(CROSSING_SAVED_EVENT));
      } else {
        setError(result.error);
      }
    });
  }

  if (!open) {
    return (
      <div>
        <div className="grid grid-cols-2 gap-3">
          {types.map((t) => (
            <button key={t} type="button" onClick={() => choose(t)} className={choiceButton}>
              {EVENT_LABELS[t]}
            </button>
          ))}
        </div>
        {saved && (
          <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-lg font-bold text-brand-800">
            <CheckIcon className="h-5 w-5 shrink-0" />
            {saved}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border-2 border-brand-700 bg-brand-50/60 p-4">
      <p className="text-lg font-extrabold text-brand-950">
        {animalLabel}: {EVENT_LABELS[open]}
      </p>

      {error && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}

      <div>
        <label htmlFor={`date-${animalId}`} className="mb-1 block text-base font-bold">
          Date
        </label>
        <input
          id={`date-${animalId}`}
          type="date"
          value={date}
          max={today}
          onChange={(e) => setDate(e.target.value)}
          className={textInput}
        />
      </div>

      {open === "SERVED" && (
        <div>
          <label htmlFor={`sire-${animalId}`} className="mb-1 block text-base font-bold">
            Which male? (optional)
          </label>
          <select
            id={`sire-${animalId}`}
            value={sireId}
            onChange={(e) => setSireId(e.target.value)}
            className={`${textInput} text-lg`}
          >
            <option value="">Not sure / not listed</option>
            {males.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <button type="button" onClick={save} disabled={pending} className={primaryButton}>
        {pending ? "Saving…" : "Save"}
      </button>
      <button
        type="button"
        onClick={() => setOpen(null)}
        disabled={pending}
        className={`${quietButton} h-12`}
      >
        Cancel
      </button>
    </div>
  );
}
