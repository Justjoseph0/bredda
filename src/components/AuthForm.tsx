"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { AuthFormState } from "@/app/actions/auth";
import { CodeStep } from "./CodeStep";
import { WhatsAppIcon } from "./Icons";
import { WaitButton } from "./WaitButton";
import { card, errorBox, label, secondaryButton, textInput, textLink } from "./styles";

type Action = (prev: AuthFormState, formData: FormData) => Promise<AuthFormState>;

type Props = {
  mode: "signup" | "login";
  action: Action;
  /** SMS sign-up: checks the code, or sends a new one. */
  codeAction?: Action;
  /** Sign-up asks for an invite code (until SMS codes are set up). */
  needsInvite?: boolean;
  /** Under the form (not on the code screen): "Continue with Google". */
  below?: React.ReactNode;
};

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

export function AuthForm({ mode, action, codeAction, needsInvite, below }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const isSignup = mode === "signup";

  if (state?.step === "code" && codeAction) {
    return (
      <CodeStep
        action={codeAction}
        first={state}
        intro={(phone) => (
          <>
            We sent a 6-number code by SMS to <strong className="whitespace-nowrap">{phone}</strong>.
          </>
        )}
        submitLabel="Create account"
        restartHref="/signup"
      />
    );
  }

  return (
    <>
      <form action={formAction} className={`${card} space-y-6 p-5`}>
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

        <WaitButton label={isSignup ? "Create account" : "Log in"} pending={pending} wait={state?.resendIn} stamp={state?.stamp} />

        <p className="text-center text-lg text-muted">
          {isSignup ? "Already have an account? " : "New here? "}
          <Link href={isSignup ? "/login" : "/signup"} className={textLink}>
            {isSignup ? "Log in" : "Create account"}
          </Link>
        </p>
      </form>
      {below}
    </>
  );
}
