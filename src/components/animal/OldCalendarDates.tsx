import { clearOldCalendarDates } from "@/app/actions/calendar";
import { CalendarIcon } from "@/components/Icons";
import { SubmitButton } from "@/components/LinkPending";

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export type OldDates = { id: string; name: string; ready: string; birth: string };

/**
 * Birth dates the farmer put in the phone calendar that are now wrong (another crossing date, not
 * pregnant, or an early birth): delete them there, then "I deleted them". `name`: shown on Today.
 */
export function OldCalendarDates({ items, showName = false }: { items: OldDates[]; showName?: boolean }) {
  if (!items.length) return null;
  return (
    <section aria-label="Old dates in your phone calendar" className="rounded-3xl border-2 border-accent-400 bg-accent-50 p-4">
      <p className="flex items-center gap-2 text-xl font-extrabold text-ink">
        <CalendarIcon className="h-6 w-6 shrink-0 text-accent-900" />
        Delete old dates from your phone calendar
      </p>
      <p className="mt-1 text-base text-ink">The birth date changed. These dates in your calendar are no longer right:</p>
      <ul className="mt-2 space-y-1 text-lg font-bold text-ink">
        {items.map((d) => (
          <li key={d.id}>
            {showName && `${d.name}: `}Get ready {day(d.ready)} · Birth {day(d.birth)}
          </li>
        ))}
      </ul>
      <form action={clearOldCalendarDates} className="mt-3">
        {items.map((d) => (
          <input key={d.id} type="hidden" name="id" value={d.id} />
        ))}
        <SubmitButton pendingLabel="Saving…" className="h-12 w-full rounded-2xl bg-action px-4 text-lg font-bold text-paper active:bg-action-press">
          I deleted them
        </SubmitButton>
      </form>
    </section>
  );
}
