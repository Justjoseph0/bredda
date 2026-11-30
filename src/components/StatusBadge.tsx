import { STATUS_LABELS, formatDate, relativeDays, type StatusResult } from "@/lib/breeding";
import { CalendarIcon } from "./Icons";

type BadgeKind = StatusResult["status"] | "OVERDUE";

const STYLES: Record<BadgeKind, { box: string; dot: string; label: string }> = {
  OPEN: { box: "bg-stone-100 text-stone-800 ring-stone-300", dot: "bg-stone-500", label: STATUS_LABELS.OPEN },
  SERVED: { box: "bg-sky-50 text-sky-900 ring-sky-200", dot: "bg-sky-600", label: STATUS_LABELS.SERVED },
  PREGNANT: { box: "bg-brand-50 text-brand-900 ring-brand-200", dot: "bg-brand-600", label: STATUS_LABELS.PREGNANT },
  DUE_SOON: { box: "bg-accent-100 text-accent-900 ring-accent-300", dot: "bg-accent-500", label: STATUS_LABELS.DUE_SOON },
  OVERDUE: { box: "bg-red-700 text-white ring-red-700", dot: "bg-white", label: "Overdue" },
};

/**
 * The coloured badge for a female's breeding status. "Due soon" turns into "Overdue" once
 * the due date has passed without a birth recorded; the status itself is unchanged.
 */
export function StatusBadge({
  status,
  dueDate,
  today,
}: {
  status: StatusResult["status"];
  dueDate?: string | null;
  today?: string;
}) {
  const kind: BadgeKind = status === "DUE_SOON" && dueDate && today && dueDate < today ? "OVERDUE" : status;
  const s = STYLES[kind];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold ring-1 ring-inset ${s.box}`}
    >
      <span aria-hidden className={`h-2 w-2 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

/** "Due 23 Feb 2027 (in 85 days)" */
export function DueDate({ dueDate, today }: { dueDate: string; today: string }) {
  return (
    <span>
      Due {formatDate(dueDate)} ({relativeDays(today, dueDate)})
    </span>
  );
}

/** A highlighted strip with the due date, amber normally and red once it has passed. */
export function DueStrip({ dueDate, today, size = "md" }: { dueDate: string; today: string; size?: "md" | "lg" }) {
  const late = dueDate < today;
  return (
    <span
      className={`flex items-center gap-2 rounded-xl font-bold ${
        late ? "bg-red-50 text-red-900" : "bg-accent-50 text-accent-900"
      } ${size === "lg" ? "p-4 text-xl" : "px-3 py-2 text-base"}`}
    >
      <CalendarIcon className={`${size === "lg" ? "h-6 w-6" : "h-5 w-5"} shrink-0`} />
      <DueDate dueDate={dueDate} today={today} />
    </span>
  );
}
