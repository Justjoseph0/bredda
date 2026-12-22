"use client";

import { useRef, useState, type ReactNode } from "react";

// Swings the tag when the mouse comes onto it, a finger touches it, or `trigger` changes.
// Each swing plays to the end, so moving off the tag never makes it jump back,
// and a new hover or touch during a swing is ignored. The animation sits behind
// motion-safe:, so nothing moves for people who turn motion off.
export function TagNudge({ origin, trigger, children }: { origin: string; trigger?: string; children: ReactNode }) {
  const [swing, setSwing] = useState(0);
  const [first] = useState(trigger);
  const playing = useRef(false);
  const start = () => {
    if (playing.current) return;
    playing.current = true;
    setSwing((n) => n + 1);
  };
  // A new `trigger` gives a new key, which restarts the swing.
  const moved = swing > 0 || trigger !== first;
  return (
    <div
      key={`${trigger ?? ""}-${swing}`}
      onPointerEnter={(e) => e.pointerType === "mouse" && start()}
      onPointerDown={(e) => e.pointerType !== "mouse" && start()}
      onAnimationStart={() => (playing.current = true)}
      onAnimationEnd={() => (playing.current = false)}
      className={moved ? "motion-safe:animate-[tag-nudge_1.7s_ease-in-out]" : ""}
      style={{ transformOrigin: origin }}
    >
      {children}
    </div>
  );
}
