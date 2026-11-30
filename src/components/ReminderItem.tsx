"use client";

import { useState, useTransition } from "react";
import { markReminderDone, undoReminderDone } from "@/app/actions/reminders";
import { CheckIcon, ClockIcon } from "./Icons";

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
    <li className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0 flex-1">
        <p className={`text-lg font-bold ${done ? "text-muted line-through decoration-2" : "text-ink"}`}>{label}</p>
        <p
          className={`mt-0.5 flex items-center gap-1.5 text-base ${
            late && !done ? "font-bold text-red-800" : "font-medium text-muted"
          }`}
        >
          <ClockIcon className="h-4 w-4 shrink-0" />
          {when}
        </p>
        {detail && <p className="mt-0.5 text-base font-medium text-muted">{detail}</p>}
        {error && <p className="mt-1 text-base font-semibold text-red-800">{error}</p>}
      </div>
      {done ? (
        <div className="flex shrink-0 items-center gap-1">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1.5 text-base font-bold text-brand-800">
            <CheckIcon className="h-4 w-4" />
            Done
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(undoReminderDone)}
            className="h-12 px-2 text-base font-semibold text-muted underline underline-offset-4"
          >
            {pending ? "Undoing…" : "Undo"}
          </button>
        </div>
      ) : (
        canComplete && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(markReminderDone)}
            className="inline-flex h-14 shrink-0 items-center gap-2 rounded-2xl bg-brand-800 px-5 text-lg font-bold text-white shadow-[0_6px_16px_-6px_rgb(11_74_49/0.6)] transition-transform active:scale-95 active:bg-brand-900 disabled:opacity-60"
          >
            {pending ? (
              "…"
            ) : (
              <>
                <CheckIcon className="h-5 w-5" />
                Done
              </>
            )}
          </button>
        )
      )}
    </li>
  );
}
