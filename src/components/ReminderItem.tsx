"use client";

import { useState, useTransition } from "react";
import { markReminderDone, undoReminderDone } from "@/app/actions/reminders";

type Props = {
  id: string;
  label: string;
  when: string;
  late: boolean;
  /** Extra detail, e.g. the expected birth date. */
  detail?: string;
  done: boolean;
  /** Show the Done button (only for reminders that are due). */
  canComplete: boolean;
};

export function ReminderItem({ id, label, when, late, detail, done, canComplete }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action(id);
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className={`text-xl font-semibold ${done ? "text-stone-500 line-through" : ""}`}>{label}</p>
        <p className={`text-lg ${late && !done ? "font-semibold text-red-800" : "text-stone-700"}`}>{when}</p>
        {detail && <p className="text-lg text-stone-700">{detail}</p>}
        {error && <p className="text-base text-red-800">{error}</p>}
      </div>
      {done ? (
        <div className="flex shrink-0 items-center gap-1">
          <span className="text-lg font-semibold text-green-800">✓ Done</span>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(undoReminderDone)}
            className="h-12 px-2 text-base text-stone-700 underline"
          >
            Undo
          </button>
        </div>
      ) : (
        canComplete && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(markReminderDone)}
            className="h-14 shrink-0 rounded-xl bg-green-700 px-5 text-xl font-semibold text-white active:bg-green-800 disabled:opacity-60"
          >
            {pending ? "…" : "Done"}
          </button>
        )
      )}
    </li>
  );
}
