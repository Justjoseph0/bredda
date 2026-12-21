"use client";

import { useState, useTransition } from "react";
import { markReminderDone, undoReminderDone } from "@/app/actions/reminders";
import { CheckIcon } from "./Icons";

type Props = {
  id: string;
  done: boolean;
  /** "hero": full-width white button on a coloured block. "row": compact green button in a list. */
  variant?: "hero" | "row";
};

/** Done / Undo for one reminder. Same actions as ReminderItem, laid out for the Today screen. */
export function DoneButton({ id, done, variant = "row" }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action(id);
      if (!result.ok) setError(result.error);
    });
  }

  const errorText = error && (
    <p role="alert" className={`mt-2 text-base font-bold ${variant === "hero" ? "text-white" : "text-red-800"}`}>
      {error}
    </p>
  );

  if (done) {
    return (
      <div className="shrink-0 text-right">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(undoReminderDone)}
          className="h-12 rounded-xl px-3 text-base font-bold text-muted underline underline-offset-4 active:bg-black/5"
        >
          {pending ? "Undoing…" : "Undo"}
        </button>
        {errorText}
      </div>
    );
  }

  const look =
    variant === "hero"
      ? "h-16 w-full bg-white text-xl text-ink active:bg-stone-100"
      : "h-14 shrink-0 bg-brand-800 px-5 text-lg text-white active:bg-brand-900";

  return (
    <div className={variant === "hero" ? "w-full" : "shrink-0"}>
      <button
        type="button"
        disabled={pending}
        onClick={() => run(markReminderDone)}
        className={`inline-flex items-center justify-center gap-2 rounded-2xl font-extrabold transition-transform active:scale-[0.97] disabled:opacity-70 ${look}`}
      >
        <CheckIcon className={variant === "hero" ? "h-6 w-6" : "h-5 w-5"} />
        {pending ? "Saving…" : variant === "hero" ? "Mark as done" : "Done"}
      </button>
      {errorText}
    </div>
  );
}
