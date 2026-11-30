"use client";

import { useState, useTransition } from "react";
import { TrashIcon } from "./Icons";
import { dangerButton, quietButton, secondaryButton } from "./styles";

type Props = {
  animalLabel: string;
  eventCount?: number;
  onDelete: () => Promise<void>;
};

// Two steps, so a farmer cannot delete an animal by tapping once by mistake.
export function DeleteAnimalButton({ animalLabel, eventCount = 0, onDelete }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className={`${secondaryButton} border-red-200 bg-transparent text-red-800 active:bg-red-50`}
      >
        <TrashIcon />
        Delete this animal
      </button>
    );
  }

  return (
    <div className="space-y-3 rounded-3xl border-2 border-red-200 bg-red-50 p-5">
      <p className="text-lg font-semibold text-red-900">Delete {animalLabel}?{" "}
        {eventCount > 0 && `Its ${eventCount} breeding ${eventCount === 1 ? "event" : "events"} will be deleted too. `}
        This cannot be undone.</p>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => onDelete())}
        className={dangerButton}
      >
        {pending ? "Deleting…" : "Yes, delete"}
      </button>
      <button type="button" onClick={() => setConfirming(false)} className={`${quietButton} bg-white`}>
        No, keep it
      </button>
    </div>
  );
}
