"use client";

import { useState, useTransition } from "react";
import { answerReminder, markReminderDone, undoReminderDone } from "@/app/actions/reminders";
import { REMINDER_QUESTIONS, type ReminderAnswer, type ReminderTypeValue } from "@/lib/reminders";
import { CheckIcon } from "./Icons";

type Props = {
  id: string;
  type: ReminderTypeValue;
  done: boolean;
  /** "hero": full-width white buttons on a coloured block. "row": compact green button in a list. */
  variant?: "hero" | "row";
};

type Result = { ok: true } | { ok: false; error: string };

/**
 * Done / Undo for one reminder. For heat and pregnancy checks, Done first asks the
 * question ("Is she on heat?"); a Yes or No records the matching event for today.
 */
export function DoneButton({ id, type, done, variant = "row" }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [chosen, setChosen] = useState<ReminderAnswer | null>(null);
  const [pending, startTransition] = useTransition();
  const hero = variant === "hero";
  const question = REMINDER_QUESTIONS[type];

  function run(call: () => Promise<Result>) {
    setError(null);
    startTransition(async () => {
      const result = await call();
      if (result.ok) setAsking(false);
      else setError(result.error);
    });
  }

  const errorText = error && (
    <p role="alert" className={`mt-2 text-base font-bold ${hero ? "text-white" : "text-red-800"}`}>
      {error}
    </p>
  );

  if (done) {
    return (
      <div className="shrink-0 text-right">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => undoReminderDone(id))}
          className="h-12 rounded-xl px-3 text-base font-bold text-muted underline underline-offset-4 active:bg-black/5"
        >
          {pending ? "Undoing…" : "Undo"}
        </button>
        {errorText}
      </div>
    );
  }

  if (asking && question) {
    const answerButton = (yes: boolean) =>
      hero
        ? "bg-white text-ink active:bg-stone-100"
        : yes
          ? "bg-brand-800 text-white active:bg-brand-900"
          : "border-2 border-brand-800 bg-white text-brand-900 active:bg-brand-50";
    return (
      <div
        role="group"
        aria-label={question.question}
        className={hero ? "w-full" : "w-full basis-full rounded-2xl border-2 border-brand-800 bg-white p-4"}
      >
        <p className={`font-extrabold ${hero ? "text-2xl" : "text-xl"}`}>{question.question}</p>
        <div className={`mt-3 grid gap-3 ${question.answers.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {question.answers.map(({ answer, label }) => (
            <button
              key={answer}
              type="button"
              disabled={pending}
              onClick={() => {
                setChosen(answer);
                run(() => answerReminder(id, answer));
              }}
              className={`flex h-16 items-center justify-center rounded-2xl px-2 text-xl font-extrabold leading-tight transition-transform active:scale-[0.97] disabled:opacity-70 ${answerButton(answer === "YES")}`}
            >
              {pending && chosen === answer ? "Saving…" : label}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() => setAsking(false)}
          className={`mt-2 h-12 w-full rounded-xl text-lg font-bold underline underline-offset-4 ${
            hero ? "active:bg-black/10" : "text-muted active:bg-black/5"
          }`}
        >
          Cancel
        </button>
        {errorText}
      </div>
    );
  }

  const look = hero
    ? "h-16 w-full bg-white text-xl text-ink active:bg-stone-100"
    : "h-14 shrink-0 bg-brand-800 px-5 text-lg text-white active:bg-brand-900";

  return (
    <div className={hero ? "w-full" : "shrink-0"}>
      <button
        type="button"
        disabled={pending}
        onClick={() => (question ? setAsking(true) : run(() => markReminderDone(id)))}
        className={`inline-flex items-center justify-center gap-2 rounded-2xl font-extrabold transition-transform active:scale-[0.97] disabled:opacity-70 ${look}`}
      >
        <CheckIcon className={hero ? "h-6 w-6" : "h-5 w-5"} />
        {pending ? "Saving…" : hero ? "Mark as done" : "Done"}
      </button>
      {errorText}
    </div>
  );
}
