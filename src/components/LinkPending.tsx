"use client";

import { useLinkStatus } from "next/link";
import { useFormStatus } from "react-dom";
import { ChevronRight } from "./Icons";

// Put these inside a <Link>. They react the instant the farmer taps, before the next page
// has arrived, so the app never looks frozen on a slow connection. They are always rendered
// and only fade in, so nothing jumps around.

const spinner = "inline-block h-5 w-5 shrink-0 rounded-full border-[3px] border-current border-t-transparent";

/** A small spinner shown while this link's page is loading. */
export function LinkSpinner({ className = "" }: { className?: string }) {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={`${spinner} transition-opacity ${pending ? "animate-spin opacity-100" : "opacity-0"} ${className}`}
    />
  );
}

/** Dims the whole card and shows a spinner on it. The link needs `relative`. */
export function LinkPendingOverlay() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-0 flex items-center justify-end rounded-3xl bg-white/70 pr-5 text-brand-800 transition-opacity ${
        pending ? "opacity-100" : "opacity-0"
      }`}
    >
      <span className={`${spinner} ${pending ? "animate-spin" : ""}`} />
    </span>
  );
}

/** "›" that turns into a spinner while the page loads. */
export function ChevronOrSpinner() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span aria-hidden className={`${spinner} animate-spin text-brand-800`} />
  ) : (
    <ChevronRight className="h-5 w-5 text-muted" />
  );
}

/** Shows `children` (an icon), swapped for a spinner while this link's page loads. */
export function IconOrSpinner({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className={`${spinner} animate-spin`} /> : <>{children}</>;
}

/** A form submit button that shows `pendingLabel` while the form is sending. */
export function SubmitButton({
  children,
  pendingLabel,
  className,
}: {
  children: React.ReactNode;
  pendingLabel: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? pendingLabel : children}
    </button>
  );
}

/** A thin pulsing bar along the top of a tab while its page loads. The link needs `relative`. */
export function LinkPendingBar() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-x-6 top-0 h-1 rounded-b-full bg-brand-700 transition-opacity ${
        pending ? "animate-pulse opacity-100" : "opacity-0"
      }`}
    />
  );
}
