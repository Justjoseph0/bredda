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
};
