"use client";

import { useEffect, useState } from "react";

/**
 * Seconds left of `seconds`, counted from when `stamp` last changed (each server reply that starts
 * a wait has a new stamp). Counts on this phone's clock from that moment, so a phone whose clock is
 * wrong still counts the right length of time.
 */
export function useCountdown(seconds: number | null | undefined, stamp: number | undefined): number {
  const [left, setLeft] = useState(Math.max(0, seconds ?? 0));
  const [startedFor, setStartedFor] = useState(stamp);
  if (startedFor !== stamp) {
    setStartedFor(stamp);
    setLeft(Math.max(0, seconds ?? 0));
  }
  useEffect(() => {
    if (!seconds || seconds <= 0) return;
    const deadline = Date.now() + seconds * 1000;
    const timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [seconds, stamp]);
  return left;
}
