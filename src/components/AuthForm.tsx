"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { AuthFormState } from "@/app/actions/auth";
import { errorBox, label, primaryButton, textInput } from "./styles";

type Props = {
  mode: "signup" | "login";
  action: (prev: AuthFormState, formData: FormData) => Promise<AuthFormState>;
};

const pinProps = {
  type: "password",
  inputMode: "numeric",
  pattern: "[0-9]{4}",
  maxLength: 4,
  minLength: 4,
  required: true,
  autoComplete: "off",
  className: `${textInput} tracking-[0.5em]`,
} as const;

export function AuthForm({ mode, action }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const isSignup = mode === "signup";

  return (
    <form action={formAction} className="space-y-6">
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

      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? "Please wait…" : isSignup ? "Create account" : "Log in"}
      </button>

      <p className="text-center text-lg">
        {isSignup ? "Already have an account? " : "New here? "}
        <Link href={isSignup ? "/login" : "/signup"} className="font-semibold text-green-800 underline">
          {isSignup ? "Log in" : "Create account"}
        </Link>
      </p>
    </form>
  );
}
