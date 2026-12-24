import type { ReminderTypeValue } from "@/lib/reminders";
import { DoneButton } from "./DoneButton";
import { CheckIcon, ClockIcon } from "./Icons";

type Props = {
  id: string;
  type: ReminderTypeValue;
  label: string;
  when: string;
  late: boolean;
  /** Extra detail, e.g. the expected birth date. */
  detail?: string;
  done: boolean;
  /** Show the Done button (only for reminders that are due). */
  canComplete: boolean;
  /** Ask "Has she given birth?" instead of just marking it done. */
  birthOverdue?: boolean;
  /** Today in Nigeria, YYYY-MM-DD. */
  today?: string;
  /** The day she was crossed: a birth cannot be recorded before it. */
  birthMin?: string;
  /** A heat check after a crossing: asks "Is she on heat again?". */
  afterCrossing?: boolean;
};

export function ReminderItem({ id, type, label, when, late, detail, done, canComplete, birthOverdue, today, birthMin, afterCrossing }: Props) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0 flex-1">
        <p className={`text-xl font-extrabold ${done ? "text-muted line-through decoration-2" : "text-ink"}`}>{label}</p>
        <p
          className={`mt-0.5 flex items-center gap-1.5 text-lg ${
            late && !done ? "font-bold text-red-800" : "font-medium text-muted"
          }`}
        >
          <ClockIcon className="h-4 w-4 shrink-0" />
          {when}
        </p>
        {detail && <p className="mt-0.5 text-base font-medium text-muted">{detail}</p>}
      </div>
      {done ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1.5 text-base font-bold text-brand-800">
          <CheckIcon className="h-4 w-4" />
          Done
        </span>
      ) : (
        canComplete && (
          <DoneButton
            id={id}
            type={type}
            done={false}
            birthOverdue={birthOverdue}
            today={today}
            birthMin={birthMin}
            afterCrossing={afterCrossing}
          />
        )
      )}
    </li>
  );
}
