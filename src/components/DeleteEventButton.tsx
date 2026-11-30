"use client";

import { useState, useTransition } from "react";
import { deleteBreedingEvent } from "@/app/actions/breeding";

// Two steps, so an event is not deleted by one tap by mistake.
export function DeleteEventButton({ eventId }: { eventId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="-mr-2 -mt-2 h-12 shrink-0 rounded-xl px-2 text-base text-red-800 underline"
      >
        Delete
      </button>
    );
  }

  return (
    <div className="mt-3 flex w-full gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await deleteBreedingEvent(eventId);
            if (!result.ok) setError(result.error);
          })
        }
        className="h-12 flex-1 rounded-xl bg-red-700 text-lg font-semibold text-white disabled:opacity-60"
      >
        {pending ? "Deleting…" : "Yes, delete"}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="h-12 flex-1 rounded-xl border-2 border-stone-300 bg-white text-lg font-semibold"
      >
        No
      </button>
      {error && <p className="text-base text-red-800">{error}</p>}
    </div>
  );
}
