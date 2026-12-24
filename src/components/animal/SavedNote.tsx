"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteBreedingEvent } from "@/app/actions/breeding";
import { CheckIcon } from "../Icons";

/**
 * "Saved: Crossed today. Undo", shown on her page right after an event is saved there.
 * Undo deletes that event again; her reminders go back to how they were.
 */
export function SavedNote({ eventId, text }: { eventId: string; text: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div role="status" className="rounded-2xl bg-brand-50 px-2.5 py-1">
      <div className="flex items-center gap-1.5">
        <CheckIcon className="h-5 w-5 shrink-0 text-brand-800" />
        <p className="min-w-0 flex-1 text-base font-bold text-brand-900">Saved: {text}</p>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await deleteBreedingEvent(eventId);
              if (result.ok) router.replace(pathname);
              else setError(result.error);
            })
          }
          className="-mr-1 h-12 shrink-0 rounded-xl px-2 text-base font-extrabold text-brand-800 underline underline-offset-4 active:bg-black/5 disabled:opacity-60"
        >
          {pending ? "Undoing…" : "Undo"}
        </button>
      </div>
      {error && (
        <p role="alert" className="pb-2 text-base font-bold text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
