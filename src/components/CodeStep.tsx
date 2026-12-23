"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { NO_CODE_YET, minSec, type CodeFormState } from "@/lib/code-form";
import { WhatsAppIcon } from "./Icons";
import { useCountdown } from "./useCountdown";
import { card, errorBox, label, primaryButton, secondaryButton, textInput, textLink } from "./styles";

type State = (CodeFormState & { phone?: string }) | undefined;
type Action = (prev: State, formData: FormData) => Promise<State>;

const EXPIRED = "This code has expired. Ask for a new one.";
// textInput's text-xl would win over a bigger size, so it is swapped out.
const codeBox = `${textInput.replace("text-xl", "")} h-16 text-center text-3xl font-bold tracking-[0.4em]`;

/**
 * The 6-number code from the SMS, for sign-up and Forgot PIN. The code works for 60 seconds: a
 * countdown shows the time left, and when it runs out the farmer can ask for a new code. The server
 * says when the next code may come (1, then 3, then 10 minutes): until then "Send a new code" counts
 * down and cannot be pressed. After the last code of the day, WhatsApp is offered instead.
 */
export function CodeStep({
  action,
  first,
  intro,
  submitLabel,
  restartHref,
}: {
  action: Action;
  first: NonNullable<State>;
  intro: (phone: string) => ReactNode;
  submitLabel: string;
  restartHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, first);
  const current = state ?? first;
  const phone = current.phone ?? first.phone ?? "";
  const submit = useRef<HTMLButtonElement>(null);
  // When the latest code was sent: replies to a wrong code do not repeat it.
  const [sentAt, setSentAt] = useState(first.sentAt);
  if (current.sentAt !== undefined && current.sentAt !== sentAt) setSentAt(current.sentAt);
  // The code whose time ran out on this phone, by when it was sent.
  const [ranOut, setRanOut] = useState<number | undefined>();
  const expired = Boolean(current.expired) || (sentAt !== undefined && ranOut === sentAt);
  // When the next code may be asked, from the latest reply that said so (a wrong code's reply does not).
  const [resend, setResend] = useState({ seconds: first.resendIn, stamp: first.stamp, whatsapp: first.whatsapp });
  if (current.stamp !== undefined && current.stamp !== resend.stamp) {
    setResend({ seconds: current.resendIn, stamp: current.stamp, whatsapp: current.whatsapp });
  }
  const noMoreCodes = resend.seconds === null;
  const waitLeft = useCountdown(resend.seconds, resend.stamp);
  const helpLink = noMoreCodes ? (current.whatsapp ?? resend.whatsapp) : undefined;
  const rawError = current.error ?? (expired ? EXPIRED : undefined);
  // The WhatsApp help below already says it.
  const error = noMoreCodes && rawError === NO_CODE_YET ? undefined : rawError;

  return (
    <form action={formAction} className={`${card} space-y-6 p-5`}>
      <p className="text-lg">{intro(phone)}</p>
      <input type="hidden" name="phone" value={phone} />

      {!expired && sentAt !== undefined && (
        <Countdown key={sentAt} seconds={current.seconds ?? 0} onDone={() => setRanOut(sentAt)} />
      )}

      {error && (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      )}
      {current.whatsapp && !noMoreCodes && (
        <a href={current.whatsapp} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
          <WhatsAppIcon />
          Open WhatsApp
        </a>
      )}
      {current.notice && !error && (
        <p role="status" className="text-lg font-bold text-brand-800">
          {current.notice}
        </p>
      )}

      {expired ? (
        !noMoreCodes && (
          <button
            type="submit"
            name="intent"
            value="resend"
            formNoValidate
            disabled={pending || waitLeft > 0}
            className={primaryButton}
          >
            {pending ? "Please wait…" : waitLeft > 0 ? `Send a new code in ${minSec(waitLeft)}` : "Send a new code"}
          </button>
        )
      ) : (
        <>
          <div>
            <label htmlFor="code" className={label}>
              Code from the SMS
            </label>
            <input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              required
              className={codeBox}
              onChange={(e) => {
                // A code filled in by the phone, or the 6th number typed, is checked at once.
                if (!pending && e.currentTarget.value.replace(/\D/g, "").length === 6 && submit.current) {
                  e.currentTarget.form?.requestSubmit(submit.current);
                }
              }}
            />
          </div>
          <button ref={submit} type="submit" name="intent" value="verify" disabled={pending} className={primaryButton}>
            {pending ? "Please wait…" : submitLabel}
          </button>
        </>
      )}

      {noMoreCodes && (
        <div className="space-y-3">
          <p className="text-lg font-bold">{helpLink ? NO_CODE_YET : "You can get 3 codes a day. Please try again tomorrow."}</p>
          {helpLink && (
            <a href={helpLink} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
              <WhatsAppIcon />
              Open WhatsApp
            </a>
          )}
        </div>
      )}

      <p className="text-center text-lg text-muted">
        Wrong number?{" "}
        <a href={restartHref} className={textLink}>
          Start again
        </a>
      </p>
    </form>
  );
}

/** "Code works for 0:45", counting down to 0, then onDone. */
function Countdown({ seconds, onDone }: { seconds: number; onDone: () => void }) {
  const [left, setLeft] = useState(seconds);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const deadline = Date.now() + seconds * 1000;
    const timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearInterval(timer);
        done.current();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [seconds]);
  const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <div role="timer" aria-label={`The code works for ${left} more seconds`} className="flex items-center justify-between gap-3 rounded-2xl bg-cream px-4 py-3">
      <span className="text-lg font-bold">The code works for</span>
      <span className="text-3xl font-extrabold tabular-nums text-brand-800">{time}</span>
    </div>
  );
}
