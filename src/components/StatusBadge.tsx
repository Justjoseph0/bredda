import { STATUS_LABELS, type StatusResult } from "@/lib/breeding";

type Kind = StatusResult["status"] | "OVERDUE";

/** Solid colours with strong contrast, readable outside in sunlight. */
const STYLES: Record<Kind, { pill: string; panel: string; label: string }> = {
  OPEN: { pill: "bg-stone-200 text-stone-900", panel: "border-2 border-line bg-white text-ink", label: STATUS_LABELS.OPEN },
  SERVED: { pill: "bg-sky-800 text-white", panel: "bg-sky-800 text-white", label: STATUS_LABELS.SERVED },
  PREGNANT: { pill: "bg-pregnant text-white", panel: "bg-pregnant text-white", label: STATUS_LABELS.PREGNANT },
  DUE_SOON: { pill: "bg-accent-400 text-action", panel: "bg-action text-paper", label: STATUS_LABELS.DUE_SOON },
  OVERDUE: { pill: "bg-red-800 text-white", panel: "bg-red-800 text-white", label: "Overdue" },
};

/** "Due soon" turns into "Overdue" once the due date has passed; the status itself is unchanged. */
function kindOf(status: StatusResult["status"], dueDate: string | null | undefined, today: string): Kind {
  return status === "DUE_SOON" && dueDate && dueDate < today ? "OVERDUE" : status;
}

/** The coloured pill for a female's breeding status. */
export function StatusBadge({
  status,
  dueDate,
  today,
  small = false,
}: {
  status: StatusResult["status"];
  dueDate?: string | null;
  today: string;
  /** Smaller, for the animals list. */
  small?: boolean;
}) {
  const s = STYLES[kindOf(status, dueDate, today)];
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-extrabold ${
        small ? "px-2.5 py-0.5 text-sm" : "px-3 py-1 text-base"
      } ${s.pill}`}
    >
      {s.label}
    </span>
  );
}
