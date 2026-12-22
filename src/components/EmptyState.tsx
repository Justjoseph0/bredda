import Link from "next/link";
import { card } from "./styles";

/**
 * Tells the farmer what to do next on an empty screen, with one big button.
 * "strong": solid laterite block, for a page's main message. "quiet": outlined, for a section.
 */
export function NextStep({
  title,
  text,
  href,
  button,
  icon,
  tone = "strong",
}: {
  title: string;
  text: React.ReactNode;
  href: string;
  button: React.ReactNode;
  icon?: React.ReactNode;
  tone?: "strong" | "quiet";
}) {
  const strong = tone === "strong";
  return (
    <section className={`rounded-3xl p-5 ${strong ? "bg-brand-800 text-white" : "border-2 border-line bg-white text-ink"}`}>
      {icon && (
        <span
          className={`mb-4 flex h-12 w-12 items-center justify-center rounded-full ${
            strong ? "bg-white text-brand-800" : "bg-brand-50 text-brand-800"
          }`}
        >
          {icon}
        </span>
      )}
      <p className={`font-extrabold leading-tight ${strong ? "text-3xl" : "text-2xl"}`}>{title}</p>
      <div className={`mt-2 text-lg font-medium ${strong ? "" : "text-muted"}`}>{text}</div>
      <Link
        href={href}
        className={`mt-5 flex h-16 w-full items-center justify-center gap-2 rounded-2xl px-5 text-xl font-extrabold transition-transform active:scale-[0.98] ${
          strong ? "bg-white text-brand-900 active:bg-stone-100" : "bg-action text-paper active:bg-action-press"
        }`}
      >
        {button}
      </Link>
    </section>
  );
}

/** A friendly card for when there is nothing to show yet, with a hint about what to do next. */
export function EmptyState({
  icon,
  title,
  children,
  action,
  compact = false,
}: {
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`${card} flex flex-col items-center text-center ${compact ? "gap-2 p-5" : "gap-3 px-6 py-8"}`}>
      <span
        className={`flex items-center justify-center rounded-full bg-accent-50 text-accent-700 ring-8 ring-accent-50/50 ${
          compact ? "h-12 w-12" : "h-16 w-16"
        }`}
      >
        {icon}
      </span>
      <p className={`font-extrabold text-ink ${compact ? "text-lg" : "text-xl"}`}>{title}</p>
      {children && <div className="max-w-xs text-lg text-muted">{children}</div>}
      {action && <div className="mt-2 w-full">{action}</div>}
    </div>
  );
}

/** Grey placeholder cards shown while a list loads. `label` is read out by screen readers. */
export function ListSkeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden className={`${card} flex items-center gap-4 p-4`}>
          <span className="h-12 w-12 shrink-0 animate-pulse rounded-2xl bg-stone-200" />
          <span className="flex-1 space-y-2">
            <span className="block h-5 w-2/3 animate-pulse rounded-full bg-stone-200" />
            <span className="block h-4 w-1/2 animate-pulse rounded-full bg-stone-100" />
          </span>
        </div>
      ))}
    </div>
  );
}
