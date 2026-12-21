"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import type { AuthFormState } from "@/app/actions/auth";
import { card, errorBox, label, primaryButton, secondaryButton, textInput, textLink } from "./styles";

type Action = (prev: AuthFormState, formData: FormData) => Promise<AuthFormState>;

type Props = {
  mode: "signup" | "login";
  action: Action;
  /** SMS sign-up: checks the code, or sends a new one. */
  codeAction?: Action;
  /** Sign-up asks for an invite code (until SMS codes are set up). */
  needsInvite?: boolean;
};

/** Same as RESEND_SECONDS on the server, which also enforces it. */
const RESEND_SECONDS = 60;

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

export function AuthForm({ mode, action, codeAction, needsInvite }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const isSignup = mode === "signup";

  if (state?.step === "code" && codeAction) return <CodeStep action={codeAction} first={state} />;

  return (
    <form action={formAction} className={`${card} space-y-6 p-5`}>
      {state?.error && (
        <p role="alert" className={errorBox}>
          {state.error}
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
          defaultValue={state?.phone ?? ""}
          className={textInput}
        />
      </div>

      <div>
        <label htmlFor="pin" className={label}>
          {isSignup ? "Choose a 4-number PIN" : "Your 4-number PIN"}
        </label>
        <input id="pin" name="pin" {...pinProps} />
      </div>

      {isSignup && (
        <div>
          <label htmlFor="pinAgain" className={label}>
            Type the PIN again
          </label>
          <input id="pinAgain" name="pinAgain" {...pinProps} />
        </div>
      )}

      {isSignup && needsInvite && (
        <div>
          <label htmlFor="invite" className={label}>
            Invite code
          </label>
          <input
            id="invite"
            name="invite"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className={textInput}
          />
        </div>
      )}

      {!isSignup && (
        <p className="-mt-3 text-right text-lg">
          <Link href="/forgot-pin" className={textLink}>
            Forgot your PIN?
          </Link>
        </p>
      )}

      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? "Please wait…" : isSignup ? "Create account" : "Log in"}
      </button>

      <p className="text-center text-lg text-muted">
        {isSignup ? "Already have an account? " : "New here? "}
        <Link href={isSignup ? "/login" : "/signup"} className={textLink}>
          {isSignup ? "Log in" : "Create account"}
        </Link>
      </p>
    </form>
  );
}

/** SMS sign-up, step 2: type the code. The account is created only when it is right. */
function CodeStep({ action, first }: { action: Action; first: NonNullable<AuthFormState> }) {
  const [state, formAction, pending] = useActionState(action, first);
  const current = state ?? first;
  const phone = current.phone ?? first.phone ?? "";

  return (
    <form action={formAction} className={`${card} space-y-6 p-5`}>
      <p className="text-lg">
        We sent a 6-number code to <strong className="whitespace-nowrap">{phone}</strong>. It works for 10 minutes.
      </p>
      {current.error && (
        <p role="alert" className={errorBox}>
          {current.error}
        </p>
      )}
      {current.notice && !current.error && (
        <p role="status" className="text-lg font-bold text-brand-800">
          {current.notice}
        </p>
      )}
      <input type="hidden" name="phone" value={phone} />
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
      <button type="submit" name="intent" value="verify" disabled={pending} className={primaryButton}>
        {pending ? "Please wait…" : "Create account"}
      </button>
      <ResendButton key={current.sentAt ?? first.sentAt} pending={pending} />
      <p className="text-center text-lg text-muted">
        Wrong number?{" "}
        <a href="/signup" className={textLink}>
          Start again
        </a>
      </p>
    </form>
  );
}

/** "Send a new code", greyed out with a countdown for 60 seconds after each code. */
function ResendButton({ pending }: { pending: boolean }) {
  const [left, setLeft] = useState(RESEND_SECONDS);
  useEffect(() => {
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, []);
  const waiting = left > 0;
  return (
    <button
      type="submit"
      name="intent"
      value="resend"
      formNoValidate
      disabled={waiting || pending}
      className={`${secondaryButton} disabled:border-line disabled:text-muted`}
    >
      {waiting ? `Send a new code in ${left}s` : "Send a new code"}
    </button>
  );
}
