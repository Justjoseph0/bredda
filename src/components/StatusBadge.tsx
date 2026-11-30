import { STATUS_LABELS, formatDate, relativeDays, type StatusResult } from "@/lib/breeding";

const COLORS = {
  OPEN: "bg-stone-200 text-stone-800",
  SERVED: "bg-sky-100 text-sky-900",
  PREGNANT: "bg-green-100 text-green-900",
  DUE_SOON: "bg-amber-200 text-amber-950",
} as const;

export function StatusBadge({ status }: { status: StatusResult["status"] }) {
  return (
    <span className={`inline-block shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-base font-semibold ${COLORS[status]}`}>
      {STATUS_LABELS[status]}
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
