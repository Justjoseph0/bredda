"use client";

import { useActionState, useState } from "react";
import { addGoogle, removeGoogle } from "@/app/actions/google";
import { SubmitButton } from "../LinkPending";
import { errorBox, label, quietButton, secondaryButton, textInput } from "../styles";
import { GoogleMark, GoogleSubmit } from "./GoogleButton";

const pinProps = {
  name: "pin",
  type: "password",
  inputMode: "numeric",
  pattern: "[0-9]{4}",
  maxLength: 4,
  minLength: 4,
  required: true,
  autoComplete: "off",
  className: `${textInput} text-center text-2xl tracking-[0.6em]`,
} as const;

type Props = {
  /** The Google account's email, when Google is added. */
  email: string | null;
  /** Whether the account has a phone number and PIN (needed to add or remove Google). */
  hasPhone: boolean;
  /** Whether the Google keys are set. */
  available: boolean;
};

/** Settings → Account: the Google account, with Add Google or Remove Google behind the PIN. */
export function GoogleSettings({ email, hasPhone, available }: Props) {
  const [addState, add, adding] = useActionState(addGoogle, undefined);
  const [removeState, remove] = useActionState(removeGoogle, undefined);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  if (email) {
    return (
      <div className="space-y-3" data-testid="google-settings">
        <p className="text-sm font-bold uppercase tracking-wide text-muted">Google</p>
        <p className="flex items-center gap-2 text-xl font-bold break-all">
          <GoogleMark />
          {email}
        </p>
        {hasPhone && !removeOpen && (
          <button type="button" className={`${quietButton} h-12 justify-start px-0 text-base underline`} onClick={() => setRemoveOpen(true)}>
            Remove Google
          </button>
        )}
        {hasPhone && removeOpen && (
          <form action={remove} className="space-y-3">
            {removeState?.error && <p role="alert" className={errorBox}>{removeState.error}</p>}
            <label htmlFor="remove-pin" className={label}>
              Type your PIN to remove Google
            </label>
            <input id="remove-pin" {...pinProps} />
            <SubmitButton pendingLabel="Removing…" className={`${quietButton} border-2 border-line`}>
              Remove Google
            </SubmitButton>
          </form>
        )}
      </div>
    );
  }

  if (removeState?.done) {
    return (
      <p role="status" className="text-lg font-medium" data-testid="google-settings">
        {removeState.done}
      </p>
    );
  }
  if (!available || !hasPhone) return null;
  // Only the button until it is tapped (a wrong PIN keeps the form open).
  if (!addOpen && !addState?.error) {
    return (
      <div data-testid="google-settings">
        <button type="button" className={`${secondaryButton} border-line text-ink`} onClick={() => setAddOpen(true)}>
          <GoogleMark />
          Add Google
        </button>
      </div>
    );
  }
  return (
    <form action={add} className="space-y-3" data-testid="google-settings">
      <p className="text-sm font-bold uppercase tracking-wide text-muted">Google</p>
      <p className="text-lg">Add Google to log in with it too. Your phone number and PIN keep working.</p>
      {addState?.error && <p role="alert" className={errorBox}>{addState.error}</p>}
      <label htmlFor="google-pin" className={label}>
        Type your PIN to add Google
      </label>
      <input id="google-pin" {...pinProps} />
      <GoogleSubmit pending={adding} />
    </form>
  );
}
