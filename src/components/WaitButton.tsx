"use client";

import { minSec } from "@/lib/code-form";
import { primaryButton } from "./styles";
import { useCountdown } from "./useCountdown";

/**
 * The form's main button. When the server said to wait before another code (`wait` seconds, from
 * the reply stamped `stamp`), it counts down and cannot be pressed until the wait is over.
 */
export function WaitButton({
  label,
  pending,
  wait,
  stamp,
}: {
  label: string;
  pending: boolean;
  wait?: number | null;
  stamp?: number;
}) {
  const left = useCountdown(wait, stamp);
  return (
    <button type="submit" disabled={pending || left > 0} className={primaryButton}>
      {pending ? "Please wait…" : left > 0 ? `${label} (wait ${minSec(left)})` : label}
    </button>
  );
}
