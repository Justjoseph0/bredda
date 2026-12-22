"use client";

import { useRef, useState, type ReactNode } from "react";

// Swings the tag when the mouse comes onto it or a finger touches it.
// Each swing plays to the end, so moving off the tag never makes it jump back,
// and a new hover or touch during a swing is ignored. The animation sits behind
// motion-safe:, so nothing moves for people who turn motion off.
export function TagNudge({ origin, children }: { origin: string; children: ReactNode }) {
  const [swing, setSwing] = useState(0);
  const playing = useRef(false);
  const start = () => {
    if (playing.current) return;
    playing.current = true;
    setSwing((n) => n + 1);
  };
  return (
    <div
      key={swing}
      onPointerEnter={(e) => e.pointerType === "mouse" && start()}
      onPointerDown={(e) => e.pointerType !== "mouse" && start()}
      onAnimationEnd={() => (playing.current = false)}
      className={swing ? "motion-safe:animate-[tag-nudge_1.7s_ease-in-out]" : ""}
      style={{ transformOrigin: origin }}
    >
      {children}
    </div>
  );
}
