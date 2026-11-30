"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { AnimalFormState, AnimalFormValues } from "@/app/actions/animals";
import { ANIMAL_TYPES, SEXES, SEX_LABELS, TYPE_LABELS } from "@/lib/animals";
import { errorBox, label, primaryButton, secondaryButton, textInput } from "./styles";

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
  "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-stone-300 bg-white px-3 py-3 text-center text-lg font-semibold has-[:checked]:border-green-700 has-[:checked]:bg-green-50 has-[:checked]:text-green-900 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-green-700";

export function AnimalForm({ action, initial = empty, submitLabel, cancelHref = "/animals" }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = state?.values ?? initial;
  const [ageMode, setAgeMode] = useState<"age" | "dob">(v.ageMode);

  return (
    <form action={formAction} className="space-y-7">
      {state?.error && (
        <p role="alert" className={errorBox}>
          {state.error}
        </p>
      )}

      <fieldset>
        <legend className={label}>What animal is it?</legend>
        <div className="grid grid-cols-3 gap-3">
          {ANIMAL_TYPES.map((t) => (
            <label key={t} className={`${tile} flex-col`}>
              <input type="radio" name="type" value={t} defaultChecked={v.type === t} required className="sr-only" />
              <span className="text-3xl" aria-hidden>
                {TYPE_LABELS[t].emoji}
              </span>
              {TYPE_LABELS[t].one}
            </label>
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
        <p className="mt-2 text-base text-stone-600">Fill in a name, a tag number, or both.</p>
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
              <label htmlFor="ageYears" className="mb-1 block text-base">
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
              <label htmlFor="ageMonths" className="mb-1 block text-base">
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
            <label htmlFor="dateOfBirth" className="mb-1 block text-base">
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
        <Link href={cancelHref} className={secondaryButton}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
