"use client";

import { useState, useTransition } from "react";
import { dangerButton, secondaryButton } from "./styles";

type Props = {
  animalLabel: string;
  onDelete: () => Promise<void>;
};

// Two steps, so a farmer cannot delete an animal by tapping once by mistake.
export function DeleteAnimalButton({ animalLabel, onDelete }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className={`${secondaryButton} border-red-700 text-red-800`}>
        Delete this animal
      </button>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border-2 border-red-300 bg-red-50 p-4">
      <p className="text-lg font-semibold text-red-900">Delete {animalLabel}? This cannot be undone.</p>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => onDelete())}
        className={dangerButton}
      >
        {pending ? "Deleting…" : "Yes, delete"}
      </button>
      <button type="button" onClick={() => setConfirming(false)} className={secondaryButton}>
        No, keep it
      </button>
    </div>
  );
}
