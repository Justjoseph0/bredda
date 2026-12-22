"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPinReset, resetPin } from "@/app/actions/pin-reset";
import { CodeStep } from "./CodeStep";
import { WhatsAppIcon } from "./Icons";
import { card, errorBox, label, primaryButton, secondaryButton, textInput, textLink } from "./styles";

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

/** Forgot PIN: the number and the new PIN first, then the code (it only works for 60 seconds). */
export function ForgotPinForm() {
  const [sent, requestAction, requesting] = useActionState(requestPinReset, undefined);

  if (sent?.step === "code") {
    return (
      <div className="mt-5">
        <CodeStep
          action={resetPin}
          first={sent}
          intro={(phone) => (
            <>
              If <strong className="whitespace-nowrap">{phone}</strong> has an account, we sent a 6-number code by SMS.
            </>
          )}
          submitLabel="Set new PIN"
          restartHref="/forgot-pin"
        />
      </div>
    );
  }

  return (
    <form action={requestAction} className={`${card} mt-5 space-y-6 p-5`}>
      <p className="text-lg text-muted">Enter your phone number and choose a new PIN. We will send you a 6-number code by SMS.</p>
      {sent?.error && (
        <p role="alert" className={errorBox}>
          {sent.error}
        </p>
      )}
      {sent?.whatsapp && (
        <a href={sent.whatsapp} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
          <WhatsAppIcon />
          Open WhatsApp
        </a>
      )}
      <div>
        <label htmlFor="phone" className={label}>
          Phone number
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0803 123 4567"
          required
          defaultValue={sent?.phone ?? ""}
          className={textInput}
        />
      </div>
      <div>
        <label htmlFor="pin" className={label}>
          New 4-number PIN
        </label>
        <input id="pin" name="pin" {...pinProps} />
      </div>
      <div>
        <label htmlFor="pinAgain" className={label}>
          Type the new PIN again
        </label>
        <input id="pinAgain" name="pinAgain" {...pinProps} />
      </div>
      <button type="submit" disabled={requesting} className={primaryButton}>
        {requesting ? "Please wait…" : "Send code"}
      </button>
      <p className="text-center text-lg text-muted">
        <Link href="/login" className={textLink}>
          Back to log in
        </Link>
      </p>
    </form>
  );
}
