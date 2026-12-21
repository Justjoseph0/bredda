import type { AnimalTypeValue } from "@/lib/animals";
import { GESTATION_DAYS, STATUS_LABELS, addDays, daysBetween, formatDate, type StatusResult } from "@/lib/breeding";

type Kind = StatusResult["status"] | "OVERDUE";

/** Solid colours with strong contrast, readable outside in sunlight. */
const STYLES: Record<Kind, { pill: string; panel: string; label: string }> = {
  OPEN: { pill: "bg-stone-200 text-stone-900", panel: "border-2 border-line bg-white text-ink", label: STATUS_LABELS.OPEN },
  SERVED: { pill: "bg-sky-800 text-white", panel: "bg-sky-800 text-white", label: STATUS_LABELS.SERVED },
  PREGNANT: { pill: "bg-brand-700 text-white", panel: "bg-brand-800 text-white", label: STATUS_LABELS.PREGNANT },
  DUE_SOON: { pill: "bg-accent-400 text-brand-950", panel: "bg-accent-400 text-brand-950", label: STATUS_LABELS.DUE_SOON },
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
}: {
  status: StatusResult["status"];
  dueDate?: string | null;
  today: string;
}) {
  const s = STYLES[kindOf(status, dueDate, today)];
  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-3 py-1 text-base font-extrabold ${s.pill}`}>
      {s.label}
    </span>
  );
}

/** "94 days to go", "Due today", "3 days overdue". */
export function daysToGo(today: string, dueDate: string): string {
  const d = daysBetween(today, dueDate);
  if (d === 0) return "Due today";
  if (d < 0) return `${-d} ${d === -1 ? "day" : "days"} overdue`;
  return `${d} ${d === 1 ? "day" : "days"} to go`;
}

/**
 * The big status block at the top of a female's page: status, due date, and a line
 * from the service date to the expected birth showing how far along she is.
 */
export function StatusPanel({
  status,
  dueDate,
  today,
  animalType,
  children,
}: {
  status: StatusResult["status"];
  dueDate: string | null;
  today: string;
  animalType: AnimalTypeValue;
  /** Shown under the status, e.g. a hint and a button when she is open. */
  children?: React.ReactNode;
}) {
  const kind = kindOf(status, dueDate, today);
  const s = STYLES[kind];
  const gestation = GESTATION_DAYS[animalType];
  const served = dueDate ? addDays(dueDate, -gestation) : null;
  const day = served ? daysBetween(served, today) : 0;
  const done = Math.min(1, Math.max(0, day / gestation));

  return (
    <section aria-label="Breeding status" className={`rounded-3xl p-5 ${s.panel}`}>
      <p className="text-base font-extrabold uppercase tracking-wide opacity-90">Status</p>
      <p className="text-4xl font-extrabold leading-tight tracking-tight">{s.label}</p>

      {dueDate && served && (
        <>
          <p className="mt-2 text-2xl font-extrabold">Due {formatDate(dueDate)}</p>
          <p className="text-xl font-bold">{daysToGo(today, dueDate)}</p>

          <div className="mt-5">
            <p className="mb-2 text-right text-base font-extrabold">
              Day {Math.min(gestation, Math.max(0, day))} of {gestation}
            </p>
            <div
              role="progressbar"
              aria-label="Pregnancy progress"
              aria-valuemin={0}
              aria-valuemax={gestation}
              aria-valuenow={Math.min(gestation, Math.max(0, day))}
              aria-valuetext={`Day ${day} of ${gestation}`}
              className={`relative h-4 rounded-full ${kind === "DUE_SOON" ? "bg-brand-950/20" : "bg-white/30"}`}
            >
              <div
                className={`h-4 rounded-full ${kind === "DUE_SOON" ? "bg-brand-950" : "bg-white"}`}
                style={{ width: `${Math.max(done * 100, 4)}%` }}
              />
            </div>
            <div className="mt-2 flex justify-between gap-3 text-base font-bold">
              <span>
                Served
                <span className="block font-semibold opacity-90">{formatDate(served)}</span>
              </span>
              <span className="text-right">
                Birth
                <span className="block font-semibold opacity-90">{formatDate(dueDate)}</span>
              </span>
            </div>
          </div>
        </>
      )}
      {children}
    </section>
  );
}
