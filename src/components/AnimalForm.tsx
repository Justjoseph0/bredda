"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import type { AnimalFormState, AnimalFormValues } from "@/app/actions/animals";
import { ANIMAL_TYPES, SEXES, SEX_LABELS, TYPE_LABELS, type AnimalTypeValue } from "@/lib/animals";
import { AnimalIcon } from "./AnimalIcon";
import { CheckIcon } from "./Icons";
import { card, errorBox, label, primaryButton, quietButton, textInput } from "./styles";

type Props = {
  action: (prev: AnimalFormState, formData: FormData) => Promise<AnimalFormState>;
  initial?: AnimalFormValues;
  submitLabel: string;
  cancelHref?: string;
};

const empty: AnimalFormValues = {
  name: "",
  tagNumber: "",
  type: "",
  sex: "",
  ageMode: "age",
  dateOfBirth: "",
  ageYears: "",
  ageMonths: "",
};

// A big tappable tile that wraps a hidden radio button.
const tile =
  "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-line bg-white px-3 py-3 text-center text-lg font-bold leading-tight text-ink transition-colors has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50 has-[:checked]:text-brand-900 has-[:checked]:shadow-[inset_0_0_0_1px_var(--color-brand-700)] has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-accent-300";

// Photos for the "What animal is it?" buttons: square, under 15 KB each (scripts/make-photos.ts).
// The positions keep the face in view if a photo is ever shown in a box of another shape.
const TYPE_PHOTOS: Record<AnimalTypeValue, { src: string; position: string }> = {
  PIG: { src: "/photos/animals/pig.webp", position: "70% 50%" },
  GOAT: { src: "/photos/animals/goat.webp", position: "39% 50%" },
  SHEEP: { src: "/photos/animals/sheep.webp", position: "50% 100%" },
  CATTLE: { src: "/photos/animals/cattle.webp", position: "60% 50%" },
  RABBIT: { src: "/photos/animals/rabbit.webp", position: "100% 50%" },
};

/**
 * A big square photo button with the name under it. Chosen: a thick dark frame, a tick in the
 * corner and the name on a dark label, so it shows without relying on colour. If the photo
 * cannot load (no signal), the line drawing shows instead.
 */
function TypeTile({ type, defaultChecked }: { type: AnimalTypeValue; defaultChecked: boolean }) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const photo = TYPE_PHOTOS[type];

  // An error that happened before the page became interactive has no handler to catch it.
  useEffect(() => {
    const el = img.current;
    if (el?.complete && el.naturalWidth === 0) setFailed(true);
  }, []);

  return (
    <label className="group flex cursor-pointer flex-col items-center gap-2 text-center">
      <input type="radio" name="type" value={type} defaultChecked={defaultChecked} required className="sr-only" />
      <span className="relative block aspect-square w-full rounded-2xl ring-2 ring-line transition-[box-shadow,transform] group-active:scale-[0.97] group-has-[:checked]:ring-[5px] group-has-[:checked]:ring-action group-has-[:focus-visible]:outline-4 group-has-[:focus-visible]:outline-offset-4 group-has-[:focus-visible]:outline-accent-500">
        <span className="absolute inset-0 overflow-hidden rounded-2xl bg-brand-50">
          {failed ? (
            <span className="flex h-full w-full items-center justify-center text-brand-800">
              <AnimalIcon type={type} className="h-1/2 w-1/2" />
            </span>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- a ready-made 288 px file; no resizing needed
            <img
              ref={img}
              src={photo.src}
              alt=""
              width={288}
              height={288}
              decoding="async"
              onError={() => setFailed(true)}
              style={{ objectPosition: photo.position }}
              className="h-full w-full object-cover"
            />
          )}
        </span>
        <span
          aria-hidden
          className="absolute -right-2 -top-2 hidden h-9 w-9 items-center justify-center rounded-full border-[3px] border-white bg-accent-400 text-action shadow-card group-has-[:checked]:flex"
        >
          <CheckIcon className="h-5 w-5" />
        </span>
      </span>
      <span className="rounded-full px-3 py-0.5 text-lg font-bold leading-tight text-ink group-has-[:checked]:bg-action group-has-[:checked]:text-paper">
        {TYPE_LABELS[type].one}
      </span>
    </label>
  );
}

export function AnimalForm({ action, initial = empty, submitLabel, cancelHref = "/animals" }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = state?.values ?? initial;
  const [ageMode, setAgeMode] = useState<"age" | "dob">(v.ageMode);

  return (
    <form action={formAction} className={`${card} space-y-7 p-5`}>
      {state?.error && (
        <p role="alert" className={errorBox}>
          {state.error}
        </p>
      )}

      <fieldset>
        <legend className={label}>What animal is it?</legend>
        <div className="grid grid-cols-3 gap-x-3 gap-y-4">
          {ANIMAL_TYPES.map((t) => (
            <TypeTile key={t} type={t} defaultChecked={v.type === t} />
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className={label}>Male or female?</legend>
        <div className="grid grid-cols-2 gap-3">
          {SEXES.map((s) => (
            <label key={s} className={tile}>
              <input type="radio" name="sex" value={s} defaultChecked={v.sex === s} required className="sr-only" />
              {SEX_LABELS[s]}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="name" className={label}>
          Name
        </label>
        <input id="name" name="name" defaultValue={v.name} maxLength={60} className={textInput} />
      </div>

      <div>
        <label htmlFor="tagNumber" className={label}>
          Tag number
        </label>
        <input id="tagNumber" name="tagNumber" defaultValue={v.tagNumber} maxLength={30} className={textInput} />
        <p className="mt-2 text-base text-muted">Fill in a name, a tag number, or both.</p>
      </div>

      <fieldset>
        <legend className={label}>How old is it?</legend>
        <div className="mb-4 grid grid-cols-2 gap-3">
          <label className={tile}>
            <input
              type="radio"
              name="ageMode"
              value="age"
              checked={ageMode === "age"}
              onChange={() => setAgeMode("age")}
              className="sr-only"
            />
            I know the age
          </label>
          <label className={tile}>
            <input
              type="radio"
              name="ageMode"
              value="dob"
              checked={ageMode === "dob"}
              onChange={() => setAgeMode("dob")}
              className="sr-only"
            />
            I know the birth date
          </label>
        </div>

        {ageMode === "age" ? (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ageYears" className="mb-1 block text-base font-semibold text-muted">
                Years
              </label>
              <input
                id="ageYears"
                name="ageYears"
                type="number"
                inputMode="numeric"
                min={0}
                max={30}
                defaultValue={v.ageYears}
                className={textInput}
              />
            </div>
            <div>
              <label htmlFor="ageMonths" className="mb-1 block text-base font-semibold text-muted">
                Months
              </label>
              <input
                id="ageMonths"
                name="ageMonths"
                type="number"
                inputMode="numeric"
                min={0}
                max={11}
                defaultValue={v.ageMonths}
                className={textInput}
              />
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="dateOfBirth" className="mb-1 block text-base font-semibold text-muted">
              Date of birth
            </label>
            <input
              id="dateOfBirth"
              name="dateOfBirth"
              type="date"
              defaultValue={v.dateOfBirth}
              className={textInput}
            />
          </div>
        )}
      </fieldset>

      <div className="space-y-3">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : submitLabel}
        </button>
        <Link href={cancelHref} className={quietButton}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
