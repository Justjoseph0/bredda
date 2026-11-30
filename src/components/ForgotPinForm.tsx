"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPinReset, resetPin } from "@/app/actions/pin-reset";
import { card, errorBox, label, primaryButton, textInput, textLink } from "./styles";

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

export function ForgotPinForm() {
  const [sent, requestAction, requesting] = useActionState(requestPinReset, undefined);
  const [reset, resetAction, resetting] = useActionState(resetPin, undefined);

  if (sent?.step !== "code") {
    return (
      <form action={requestAction} className={`${card} mt-5 space-y-6 p-5`}>
        <p className="text-lg text-muted">Enter your phone number. We will send you a 6-number code by SMS.</p>
        {sent?.error && (
          <p role="alert" className={errorBox}>
            {sent.error}
          </p>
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

  return (
    <form action={resetAction} className={`${card} mt-5 space-y-6 p-5`}>
      <p className="text-lg text-muted">
        If <strong>{sent.phone}</strong> has an account, a code is on its way by SMS. It works for 10 minutes.
      </p>
      {reset?.error && (
        <p role="alert" className={errorBox}>
          {reset.error}
        </p>
      )}
      <input type="hidden" name="phone" value={sent.phone} />
      <div>
        <label htmlFor="code" className={label}>
          Code from the SMS
        </label>
        <input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          className={`${textInput} text-center text-2xl tracking-[0.4em]`}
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
      <button type="submit" disabled={resetting} className={primaryButton}>
        {resetting ? "Please wait…" : "Set new PIN"}
      </button>
      <p className="text-center text-lg text-muted">
        No SMS?{" "}
        <a href="/forgot-pin" className={textLink}>
          Ask for a new code
        </a>
      </p>
    </form>
  );
}
