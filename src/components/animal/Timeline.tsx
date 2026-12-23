import { daysBetween, formatDate } from "@/lib/breeding";

/**
 * A line from the day she was crossed to her expected birth, with a dot for today.
 * Drawn on a coloured card: white line, white text.
 */
export function Timeline({ crossed, birth, today }: { crossed: string; birth: string; today: string }) {
  const total = Math.max(1, daysBetween(crossed, birth));
  const day = Math.min(total, Math.max(0, daysBetween(crossed, today)));
  const share = (day / total) * 100;
  const short = (iso: string) => formatDate(iso).replace(/ \d{4}$/, "");
  return (
    <div>
      <div
        role="progressbar"
        aria-label="From crossing to birth"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={day}
        aria-valuetext={`Day ${day} of ${total}`}
        className="relative mx-2.5 my-3 h-2 rounded-full bg-white/35"
      >
        <div className="h-2 rounded-full bg-white" style={{ width: `${share}%` }} />
        {/* Today */}
        <span
          aria-hidden
          className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-accent-400"
          style={{ left: `${share}%` }}
        />
      </div>
      <div className="flex justify-between gap-3 text-base font-bold leading-snug">
        <span>
          Crossed
          <span className="block font-semibold opacity-90">{short(crossed)}</span>
        </span>
        <span className="text-center">
          Today
          <span className="block font-semibold opacity-90">
            Day {day} of {total}
          </span>
        </span>
        <span className="text-right">
          Birth
          <span className="block font-semibold opacity-90">{short(birth)}</span>
        </span>
      </div>
    </div>
  );
}
