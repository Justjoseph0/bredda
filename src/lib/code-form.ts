// What the sign-up and Forgot PIN code screens get back from the server. Shared by the server
// actions and the code screen, so it has no server-only imports.
export type CodeFormState = {
  error?: string;
  /** VerifyNow or the SMS is not working: show the "Open WhatsApp" button with this link. */
  whatsapp?: string;
  /** Show the code screen. */
  step?: "code";
  /** Seconds the code still works, for the countdown. 0 when it has run out. */
  seconds?: number;
  /** The code can no longer be used: show "Send a new code". */
  expired?: boolean;
  /** Changes with every new code, so the countdown starts again. */
  sentAt?: number;
  notice?: string;
  /**
   * Seconds until another code may be asked for this number: the button counts down and cannot be
   * pressed until then. null: no more codes today (the WhatsApp help is shown instead).
   */
  resendIn?: number | null;
  /** Changes with every reply that sets resendIn, so its countdown starts again. */
  stamp?: number;
};

/** "1:05": minutes and seconds, for waits and countdowns. */
export const minSec = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Shown when no more codes can be sent to a number today. */
export const NO_CODE_YET = "No code yet? Message us on WhatsApp";
