"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { logBreedingEvent } from "@/app/actions/breeding";
import { addDays, type EventTypeValue } from "@/lib/breeding";
import { CROSSING_SAVED_EVENT } from "@/lib/push-client";
import { CalendarIcon } from "../Icons";
import type { MaleOption } from "../EventLogger";
import { errorBox, textInput } from "../styles";

type Props = {
  animalId: string;
  /** Males of the same kind, offered when a date is picked. */
  males: MaleOption[];
  /** Today in Nigeria, YYYY-MM-DD. */
  today: string;
  /** "In heat" is already saved for today: no need to offer it again. */
  heatToday?: boolean;
};

const big =
  "flex h-14 items-center justify-center rounded-2xl px-2 text-xl font-extrabold leading-tight transition-transform active:scale-[0.97] disabled:opacity-70";

/**
 * A female not crossed yet: "When did you cross her?" Today or Yesterday saves at once;
 * Pick a date opens a date (and male) picker. "She's on heat now" saves In heat for today.
 * After saving, the page shows her next job, with Undo (see SavedNote). "I don't know the date"
 * saves nothing: she stays not crossed.
 */
export function CrossQuestion({ animalId, males, today, heatToday = false }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [picking, setPicking] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [date, setDate] = useState(today);
  const [sireId, setSireId] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(type: EventTypeValue, day: string, which: string, sire: string | null = null) {
    setChosen(which);
    setError(null);
    startTransition(async () => {
      const result = await logBreedingEvent({
        animalId,
        type,
        date: day,
        sireId: sire,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // Her page now shows the next job, and "Saved … Undo" for this event.
      router.replace(`${pathname}?saved=${result.eventId}`);
      // A crossing is the moment to offer phone reminders (src/components/push/PushPrompt.tsx).
      if (type === "SERVED") window.dispatchEvent(new Event(CROSSING_SAVED_EVENT));
    });
  }

  const label = (which: string, text: string) => (pending && chosen === which ? "Saving…" : text);
  const errorText = error && (
    <p role="alert" className={`${errorBox} mt-3`}>
      {error}
    </p>
  );

  const heatButton = !heatToday && (
    <button
      type="button"
      disabled={pending}
      onClick={() => save("IN_HEAT", today, "heat")}
      className="mt-1 h-12 w-full rounded-xl text-lg font-bold underline underline-offset-4 active:bg-white/10"
    >
      {label("heat", "She’s on heat now")}
    </button>
  );

  return (
    <section aria-labelledby="cross-question" className="rounded-3xl bg-action p-4 text-paper">
      <h2 id="cross-question" className="text-[1.4rem] font-extrabold leading-tight tracking-tight">
        When did you cross her?
      </h2>
      {!picking && !unknown && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setUnknown(true);
            setError(null);
          }}
          className="-ml-1 h-10 rounded-lg px-1 text-base font-bold underline underline-offset-4 opacity-90 active:bg-white/10"
        >
          I don’t know the date
        </button>
      )}

      {picking ? (
        <div className="mt-3 space-y-3">
          <label htmlFor={`cross-date-${animalId}`} className="block text-lg font-bold">
            Day she was crossed
          </label>
          <input
            id={`cross-date-${animalId}`}
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            className={`${textInput} border-transparent font-bold`}
          />
          {males.length > 0 && (
            <div>
              <label htmlFor={`cross-sire-${animalId}`} className="mb-1 block text-lg font-bold">
                Which male? (optional)
              </label>
              <select
                id={`cross-sire-${animalId}`}
                value={sireId}
                onChange={(e) => setSireId(e.target.value)}
                className={`${textInput} border-transparent text-lg`}
              >
                <option value="">Not sure / not listed</option>
                {males.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => save("SERVED", date, "pick", sireId || null)}
            className={`${big} w-full bg-accent-400 text-action active:bg-accent-500`}
          >
            {label("pick", "Save")}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setPicking(false);
              setError(null);
            }}
            className="h-12 w-full rounded-xl text-lg font-bold underline underline-offset-4 active:bg-white/10"
          >
            Cancel
          </button>
          {errorText}
        </div>
      ) : unknown ? (
        <>
          <p role="status" className="mt-3 rounded-2xl bg-white/10 p-4 text-xl font-bold leading-snug">
            Come back when she’s on heat or you cross her.
          </p>
          {heatButton}
          <button
            type="button"
            disabled={pending}
            onClick={() => setUnknown(false)}
            className="h-12 w-full rounded-xl text-lg font-bold underline underline-offset-4 opacity-90 active:bg-white/10"
          >
            I know the date
          </button>
          {errorText}
        </>
      ) : (
        <>
          <div className="mt-1 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={pending}
              onClick={() => save("SERVED", today, "today")}
              className={`${big} bg-accent-400 text-action active:bg-accent-500`}
            >
              {label("today", "Today")}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => save("SERVED", addDays(today, -1), "yesterday")}
              className={`${big} bg-accent-400 text-action active:bg-accent-500`}
            >
              {label("yesterday", "Yesterday")}
            </button>
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setDate(today);
              setPicking(true);
              setError(null);
            }}
            className={`${big} mt-2.5 h-14 w-full gap-2 bg-white text-ink active:bg-stone-100`}
          >
            <CalendarIcon className="h-6 w-6" />
            Pick a date
          </button>
{heatButton}
          {errorText}
        </>
      )}
    </section>
  );
}
