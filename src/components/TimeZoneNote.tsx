"use client";

import { useSyncExternalStore } from "react";
import { ClockIcon } from "./Icons";

// For farmers whose phone is not on Nigerian time: reminders follow Nigerian time for now
// (07:00 and 18:00 in Nigeria are 06:00 and 17:00 UTC).

const NIGERIA_OFFSET_MINUTES = 60;

function localTimes(): string | null {
  if (-new Date().getTimezoneOffset() === NIGERIA_OFFSET_MINUTES) return null;
  const at = (utcHour: number) => {
    const d = new Date();
    d.setUTCHours(utcHour, 0, 0, 0);
    return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  };
  return `${at(6)} and ${at(17)}`;
}
const never = () => () => {};

export function TimeZoneNote({ className = "" }: { className?: string }) {
  const local = useSyncExternalStore(never, localTimes, () => null);
  if (!local) return null;
  return (
    <p className={`flex gap-2 rounded-2xl bg-accent-100 p-4 text-base ${className}`} data-testid="time-zone-note">
      <ClockIcon className="mt-0.5 h-5 w-5 shrink-0 text-accent-700" />
      <span>
        Reminders follow Nigerian time for now: 07:00 and 18:00 in Nigeria. Where you are, that is {local}.
      </span>
    </p>
  );
}
