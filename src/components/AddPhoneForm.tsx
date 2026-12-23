"use client";

import { useActionState, useState } from "react";
import { addPhone, addPhoneCode } from "@/app/actions/add-phone";
import { CodeStep } from "./CodeStep";
import { WhatsAppIcon } from "./Icons";
import { WaitButton } from "./WaitButton";
import { errorBox, label, secondaryButton, textInput } from "./styles";

const pinProps = {
  type: "password",
  inputMode: "numeric",
  pattern: "[0-9]{4}",
  maxLength: 4,
  minLength: 4,
  required: true,
  autoComplete: "off",
  className: `${textInput} text-center text-2xl tracking-[0.6em]`,
} as const;

/**
 * Settings → Add a phone number (accounts that log in only with Google). Only a button until it is
 * tapped. `textsOn`: reminder texts are set up, so the form may mention them.
 */
export function AddPhoneForm({ textsOn }: { textsOn: boolean }) {
  const [state, formAction, pending] = useActionState(addPhone, undefined);
  const [open, setOpen] = useState(false);

  if (!open && !state) {
    return (
      <div data-testid="add-phone">
        <button type="button" className={`${secondaryButton} h-auto min-h-14 flex-col gap-0 py-2`} onClick={() => setOpen(true)}>
          Add phone number
          <span className="text-base font-medium text-muted">Nigerian numbers only</span>
        </button>
      </div>
    );
  }

  if (state?.step === "code") {
    return (
      <div data-testid="add-phone">
        <CodeStep
          action={addPhoneCode}
          first={state}
          intro={(phone) => (
            <>
              We sent a 6-number code by SMS to <strong className="whitespace-nowrap">{phone}</strong>.
            </>
          )}
          submitLabel="Add phone number"
          restartHref="/settings"
        />
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-5" data-testid="add-phone">
      <p className="text-sm font-bold uppercase tracking-wide text-muted">Add phone number</p>
      <p className="text-lg">
        {textsOn
          ? "Add your number to also log in with it and a PIN, get reminder texts, and use “Forgot your PIN?”."
          : "Add your number to also log in with it and a PIN, and use “Forgot your PIN?”."}{" "}
        Nigerian numbers only.
      </p>
      {state?.error && (
        <p role="alert" className={errorBox}>
          {state.error}
        </p>
      )}
      {state?.whatsapp && (
        <a href={state.whatsapp} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
          <WhatsAppIcon />
          Open WhatsApp
        </a>
      )}
      <div>
        <label htmlFor="add-phone" className={label}>
          Phone number
        </label>
        <input
          id="add-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0803 123 4567"
          required
          defaultValue={state?.phone ?? ""}
          className={textInput}
        />
      </div>
      <div>
        <label htmlFor="add-pin" className={label}>
          Choose a 4-number PIN
        </label>
        <input id="add-pin" name="pin" {...pinProps} />
      </div>
      <div>
        <label htmlFor="add-pin-again" className={label}>
          Type the PIN again
        </label>
        <input id="add-pin-again" name="pinAgain" {...pinProps} />
      </div>
      <WaitButton label="Send code" pending={pending} wait={state?.resendIn} stamp={state?.stamp} />
    </form>
  );
}
