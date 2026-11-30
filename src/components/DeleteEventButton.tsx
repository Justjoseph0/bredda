"use client";

import { useState, useTransition } from "react";
import { deleteBreedingEvent } from "@/app/actions/breeding";
import { TrashIcon } from "./Icons";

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
        className="-mr-2 -mt-2 inline-flex h-12 shrink-0 items-center gap-1.5 rounded-xl px-3 text-base font-bold text-red-800 active:bg-red-50"
      >
        <TrashIcon className="h-4 w-4" />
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
        className="h-12 flex-1 rounded-2xl bg-red-700 text-lg font-bold text-white active:bg-red-800 disabled:opacity-60"
      >
        {pending ? "Deleting…" : "Yes, delete"}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="h-12 flex-1 rounded-2xl border-2 border-line bg-white text-lg font-bold"
      >
        No
      </button>
      {error && <p className="text-base text-red-800">{error}</p>}
    </div>
  );
}
