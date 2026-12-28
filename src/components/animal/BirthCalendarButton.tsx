"use client";

// "Put birth date in my phone calendar": iPhone gets the calendar file (one tap, alerts kept);
// Android gets Google Calendar, one date at a time, with how to set the alert to 7am, and the file
// for other calendar apps. What each phone does: src/lib/birth-calendar.ts.
import { useState, useSyncExternalStore } from "react";
import { CalendarIcon, CheckIcon } from "@/components/Icons";
import { currentPlatform } from "@/lib/install";

const never = () => () => {};
const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export function BirthCalendarButton({ animalId, ready, birth, added }: { animalId: string; ready: string; birth: string; added: boolean }) {
  // The phone is only known in the browser: null on the server, then iOS or Android.
  const os = useSyncExternalStore(never, () => currentPlatform().os, () => null);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(added);
  const href = (to: string) => `/api/calendar/${encodeURIComponent(animalId)}?to=${to}`;
  const button =
    "flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-brand-800 bg-white px-4 py-2 text-center text-lg font-extrabold leading-snug text-brand-900 active:bg-brand-50";

  return (
    <section aria-label="Phone calendar" className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-black/[0.03]">
      {done && (
        <p className="mb-3 flex items-center gap-2 text-lg font-bold text-pregnant">
          <CheckIcon className="h-5 w-5" /> Added to your phone calendar
        </p>
      )}
      {os === "ios" ? (
        // A new tab: a home-screen app hands the file to Safari, which offers "Add to Calendar".
        <a href={href("ics")} target="_blank" rel="noopener" onClick={() => setDone(true)} className={button}>
          <CalendarIcon className="h-6 w-6" />
          {done ? "Add to my calendar again" : "Put birth date in my phone calendar"}
        </a>
      ) : (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={button}>
          <CalendarIcon className="h-6 w-6" />
          {done ? "Add to my calendar again" : "Put birth date in my phone calendar"}
        </button>
      )}
      <p className="mt-2 text-base text-muted">
        Two dates with an alert at 7am: get ready on {day(ready)}, birth on {day(birth)}.
      </p>

      {os !== "ios" && open && (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          <p className="text-base font-bold text-ink">Add each date in Google Calendar:</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <a href={href("google-ready")} target="_blank" rel="noopener" onClick={() => setDone(true)} className={`${button} min-h-12 text-base`}>
              1. Get ready · {day(ready)}
            </a>
            <a href={href("google-birth")} target="_blank" rel="noopener" onClick={() => setDone(true)} className={`${button} min-h-12 text-base`}>
              2. Birth · {day(birth)}
            </a>
          </div>
          <div className="rounded-2xl bg-accent-50 p-3 text-base text-accent-900 ring-1 ring-accent-200">
            <p className="font-bold">Google Calendar may remind you at another time.</p>
            <p className="mt-1">To get it at 7am: tap Save, open the date in your calendar, tap the pencil, tap the reminder (like “30 minutes before”) and choose “At time of event”. Then Save.</p>
          </div>
          <p className="text-base text-muted">
            Another calendar app?{" "}
            <a href={href("ics")} onClick={() => setDone(true)} className="font-bold text-brand-800 underline decoration-2 underline-offset-4">
              Download the calendar file
            </a>{" "}
            and open it. It keeps the 7am alerts.
          </p>
        </div>
      )}
    </section>
  );
}
