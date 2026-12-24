"use client";

import { useState, useTransition } from "react";
import { answerReminder, markReminderDone, undoReminderDone } from "@/app/actions/reminders";
import { questionFor, type ReminderAnswer, type ReminderTypeValue } from "@/lib/reminders";
import { CheckIcon } from "./Icons";

type Props = {
  id: string;
  type: ReminderTypeValue;
  /** Done today, or "Not yet" today: shows Undo. */
  done: boolean;
  /** "Get ready for birth" whose expected birth date has passed: asks "Has she given birth?". */
  birthOverdue?: boolean;
  /** Today in Nigeria, YYYY-MM-DD, for the birth date picker. */
  today?: string;
  /** The day she was served: the birth date cannot be earlier. */
  birthMin?: string;
  /** "hero": full-width white buttons on a coloured block. "row": small outline button in a list. */
  variant?: "hero" | "row";
  /** Show the question at once, with no Done button first and no Cancel (her page's main question). */
  askNow?: boolean;
  /** A heat check after a crossing: asks "Is she on heat again?". */
  afterCrossing?: boolean;
  /** With askNow: leave out the question's words, when the job's own title already asks it (Today). */
  hideQuestion?: boolean;
};

type Result = { ok: true } | { ok: false; error: string };

/**
 * Done / Undo for one reminder. For heat and pregnancy checks, and for a birth that is
 * overdue, Done first asks a question; some answers record the matching event.
 */
export function DoneButton({ id, type, done, birthOverdue = false, today, birthMin, variant = "row", askNow = false, afterCrossing = false, hideQuestion = false }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(askNow);
  const [pickingDate, setPickingDate] = useState(false);
  const [birthDate, setBirthDate] = useState(today ?? "");
  const [chosen, setChosen] = useState<ReminderAnswer | null>(null);
  const [pending, startTransition] = useTransition();
  const hero = variant === "hero";
  const question = questionFor(type, birthOverdue, afterCrossing);

  function run(call: () => Promise<Result>) {
    setError(null);
    startTransition(async () => {
      const result = await call();
      if (result.ok) {
        setAsking(askNow);
        setPickingDate(false);
      } else setError(result.error);
    });
  }

  function close() {
    setAsking(askNow);
    setPickingDate(false);
    setError(null);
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
          className={`h-12 rounded-xl px-3 font-bold underline underline-offset-4 ${
            hero ? "text-lg text-white active:bg-black/10" : "text-base text-muted active:bg-black/5"
          }`}
        >
          {pending ? "Undoing…" : "Undo"}
        </button>
        {errorText}
      </div>
    );
  }

  const panel = hero ? "w-full" : "w-full basis-full rounded-2xl border-2 border-brand-800 bg-white p-4";
  // In a list, asked at once: the answers sit under the row, without a box.
  const inRow = !hero && askNow && hideQuestion;
  const bigButton = (yes: boolean) =>
    `flex ${inRow ? "h-14 text-lg" : "h-16 text-xl"} items-center justify-center rounded-2xl px-2 font-extrabold leading-tight transition-transform active:scale-[0.97] disabled:opacity-70 ${
      hero
        ? "bg-white text-ink active:bg-stone-100"
        : yes
          ? "bg-action text-paper active:bg-action-press"
          : "border-2 border-brand-800 bg-white text-brand-900 active:bg-brand-50"
    }`;
  const cancel = (
    <button
      type="button"
      disabled={pending}
      onClick={close}
      className={`mt-2 h-12 w-full rounded-xl text-lg font-bold underline underline-offset-4 ${
        hero ? "active:bg-black/10" : "text-muted active:bg-black/5"
      }`}
    >
      Cancel
    </button>
  );

  // "Has she given birth?" Yes: pick the day, then save the birth.
  if (asking && pickingDate) {
    return (
      <div role="group" aria-label="When did she give birth?" className={panel}>
        <label htmlFor={`birth-${id}`} className={`block font-extrabold ${hero ? "text-2xl" : "text-xl"}`}>
          When did she give birth?
        </label>
        <input
          id={`birth-${id}`}
          type="date"
          value={birthDate}
          min={birthMin}
          max={today}
          onChange={(e) => setBirthDate(e.target.value)}
          className="mt-3 block h-16 w-full rounded-2xl border-2 border-brand-800 bg-white px-4 text-xl font-bold text-ink focus:outline-none focus:ring-4 focus:ring-accent-300"
        />
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => answerReminder(id, "YES", birthDate))}
          className={`mt-3 w-full ${bigButton(true)}`}
        >
          {pending ? "Saving…" : "Save birth"}
        </button>
        {cancel}
        {errorText}
      </div>
    );
  }

  if (asking && question) {
    return (
      <div role="group" aria-label={question.question} className={inRow ? "w-full basis-full" : panel}>
        {!(askNow && hideQuestion) && <p className={`mb-3 font-extrabold ${hero ? "text-2xl" : "text-xl"}`}>{question.question}</p>}
        <div className={`grid gap-3 ${question.answers.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {question.answers.map(({ answer, label }) => (
            <button
              key={answer}
              type="button"
              disabled={pending}
              onClick={() => {
                setChosen(answer);
                if (birthOverdue && answer === "YES") {
                  setBirthDate(today ?? "");
                  setPickingDate(true);
                } else run(() => answerReminder(id, answer));
              }}
              className={bigButton(answer === "YES")}
            >
              {pending && chosen === answer ? "Saving…" : label}
            </button>
          ))}
        </div>
        {!askNow && cancel}
        {errorText}
      </div>
    );
  }

  const look = hero
    ? "h-16 w-full bg-white text-xl text-ink active:bg-stone-100"
    : "h-12 min-w-24 shrink-0 border-2 border-brand-800 bg-white px-4 text-base text-brand-800 active:bg-brand-50";

  return (
    <div className={hero ? "w-full" : "shrink-0"}>
      <button
        type="button"
        disabled={pending}
        onClick={() => (question ? setAsking(true) : run(() => markReminderDone(id)))}
        className={`inline-flex items-center justify-center gap-1.5 rounded-2xl font-extrabold transition-transform active:scale-[0.97] disabled:opacity-70 ${look}`}
      >
        <CheckIcon className={hero ? "h-6 w-6" : "h-4 w-4"} />
        {pending ? "Saving…" : hero ? "Mark as done" : "Done"}
      </button>
      {errorText}
    </div>
  );
}
