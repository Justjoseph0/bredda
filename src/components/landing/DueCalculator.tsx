"use client";

import Link from "next/link";
import { useCallback, useId, useState } from "react";
import { ANIMAL_TYPES, TYPE_LABELS, type AnimalTypeValue } from "@/lib/animals";
import { GESTATION_DAYS, addDays, daysBetween, relativeDays } from "@/lib/breeding";
import { REMINDER_LABELS, planReminders } from "@/lib/reminders";
import { CalculatorPhoto, useShownAnimal } from "./CalculatorPhoto";
import { EarTag } from "./EarTag";

// Pick the animal and the day she was crossed: the tag shows her due date, and the list
// shows the jobs Bredda would put on her Today screen. Worked out with the app's own rules
// (planReminders and GESTATION_DAYS), so the dates always match what the app does.

const TAG: Record<AnimalTypeValue, { name: string; number: string; spoken: string }> = {
  PIG: { name: "MAMA PIG", number: "014", spoken: "Mama Pig" },
  GOAT: { name: "MAMA GOAT", number: "027", spoken: "Mama Goat" },
  SHEEP: { name: "MAMA SHEEP", number: "009", spoken: "Mama Sheep" },
  CATTLE: { name: "MAMA COW", number: "102", spoken: "Mama Cow" },
  RABBIT: { name: "MAMA RABBIT", number: "031", spoken: "Mama Rabbit" },
};

type Job = { title: string; date: string; birth?: boolean };

function jobsFor(animal: AnimalTypeValue, crossed: string): Job[] {
  const served = { id: "crossed", type: "SERVED" as const, date: new Date(`${crossed}T00:00:00Z`), createdAt: new Date(0) };
  return [
    ...planReminders([served], animal).map((r) => ({ title: REMINDER_LABELS[r.type], date: r.dueDate })),
    { title: "Due to give birth", date: addDays(crossed, GESTATION_DAYS[animal]), birth: true },
  ];
}

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);
// "Thu 15 Apr 2027"; the weekday is left off on narrow phones so each job stays on one line.
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const dayMonthYear = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const tagDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const spokenDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * `today` comes from the server for each visit (Nigerian time, the same clock the app uses),
 * so the right date is in the HTML from the first paint and never jumps.
 */
/** needsInvite: sign-up asks for an invite code (the server's sign-up mode is "invite"). */
export function DueCalculator({ today, needsInvite }: { today: string; needsInvite: boolean }) {
  const [animal, setAnimal] = useState<AnimalTypeValue>("PIG");
  const [crossed, setCrossed] = useState(today);
  // The other animals' photos are fetched only once someone uses the calculator.
  const [used, setUsed] = useState(false);
  const [photos, setPhotos] = useState<Partial<Record<AnimalTypeValue, "loading" | "loaded" | "failed">>>({});
  const setPhoto = useCallback(
    (a: AnimalTypeValue, s: "loading" | "loaded" | "failed") => setPhotos((p) => (p[a] === s ? p : { ...p, [a]: s })),
    [],
  );
  // The photo, the tag and the list follow `shown`, which waits for the new photo to be ready.
  const shown = useShownAnimal(animal, photos);
  const ids = useId();
  const jobs = jobsFor(shown, crossed);
  const birth = jobs[jobs.length - 1];
  const tag = TAG[shown];
  const min = addDays(today, -365);
  const max = addDays(today, 30);

  return (
    // Phones: controls, photo with the tag, list. Wide screens: controls and list on the left,
    // the photo with the tag on the right.
    <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,21rem)] md:grid-rows-[auto_auto] md:gap-x-16 md:gap-y-5">
      <div>
        <h2 className="text-[2.6rem] font-extrabold leading-[0.95] tracking-tight md:text-[3.25rem]">Work out her due date.</h2>

        <fieldset className="mt-5">
          <legend className="text-lg font-bold">Animal</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {ANIMAL_TYPES.map((t) => (
              <label
                key={t}
                className={`flex h-14 cursor-pointer select-none items-center rounded-[4px] px-5 text-lg font-bold transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-paper ${
                  t === animal
                    ? "bg-paper text-brand-900"
                    : "inset-ring-2 inset-ring-paper/55 hover:bg-paper/15 hover:inset-ring-paper active:bg-paper/30"
                }`}
              >
                <input
                  type="radio"
                  name={`${ids}-animal`}
                  value={t}
                  checked={t === animal}
                  onChange={() => {
                    setAnimal(t);
                    setUsed(true);
                  }}
                  className="sr-only"
                />
                {TYPE_LABELS[t].one}
              </label>
            ))}
          </div>
        </fieldset>

        <label htmlFor={`${ids}-date`} className="mt-4 block text-lg font-bold">
          Date she was crossed
        </label>
        <input
          id={`${ids}-date`}
          type="date"
          value={crossed}
          min={min}
          max={max}
          onChange={(e) => {
            const v = e.target.value;
            if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v >= min && v <= max) setCrossed(v);
            setUsed(true);
          }}
          className="mt-2 h-14 w-full max-w-xs rounded-[4px] bg-transparent px-4 text-2xl font-bold tabular-nums text-paper inset-ring-2 inset-ring-paper/55 [color-scheme:dark] transition-[box-shadow] hover:inset-ring-paper focus-visible:inset-ring-paper focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-paper!"
        />
      </div>

      <div className="md:col-start-2 md:row-span-2 md:row-start-1 md:self-center">
        <CalculatorPhoto
          shown={shown}
          loadAll={used}
          status={photos}
          setStatus={setPhoto}
          tag={(className) => (
            <EarTag
              id="calc"
              name={tag.name}
              number={tag.number}
              due={tagDate.format(utc(birth.date)).toUpperCase()}
              label={`A yellow ear tag: ${tag.spoken}, tag ${tag.number}, due ${spokenDate.format(utc(birth.date))}`}
              swingOnLoad={false}
              swingKey={`${shown}-${crossed}`}
              fadeDue
              className={className}
            />
          )}
        />
      </div>

      <div>
        {/* The list for every animal sits in the same spot, hidden but for the one shown, so the
            space always fits the longest list and nothing below moves when the animal changes. */}
        <div className="grid max-w-xl">
          <ol aria-live="polite" className="border-t border-paper/25 [grid-area:1/1]">
            <JobRows jobs={jobs} today={today} />
          </ol>
          {ANIMAL_TYPES.map((a) => (
            <ol key={a} aria-hidden className="invisible border-t border-paper/25 [grid-area:1/1]">
              <JobRows jobs={jobsFor(a, crossed)} today={today} />
            </ol>
          ))}
        </div>
        <p className="mt-4 max-w-xl text-pretty text-lg leading-snug text-paper-muted">
          Bredda keeps these dates for every animal and puts each job on your Today screen on the day.{" "}
          <Link
            href="/signup"
            className="rounded-sm font-bold text-paper underline decoration-paper/50 decoration-2 underline-offset-4 transition-colors hover:decoration-paper active:text-paper/70 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-paper!"
          >
            Create account
          </Link>
          {needsInvite ? " (you need an invite code)." : "."}
        </p>
      </div>

    </div>
  );
}

function JobRows({ jobs, today }: { jobs: Job[]; today: string }) {
  return jobs.map((j) => {
    const past = daysBetween(today, j.date) < 0;
    return (
      <li
        key={j.title}
        className={`grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-b border-paper/25 py-2 ${past ? "opacity-60" : ""}`}
      >
        <span className={`text-lg ${j.birth ? "font-extrabold" : "font-bold"}`}>{j.title}</span>
        <span className="text-right text-lg tabular-nums">
          <span className={j.birth ? "font-extrabold" : "font-semibold"}>
            <span className="hidden sm:inline">{weekday.format(utc(j.date))} </span>
            {dayMonthYear.format(utc(j.date))}
          </span>
          <span className="ml-3 hidden text-base text-paper-muted sm:inline">{relativeDays(today, j.date)}</span>
        </span>
      </li>
    );
  });
}
