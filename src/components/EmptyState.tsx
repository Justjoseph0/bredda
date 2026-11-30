import { card } from "./styles";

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
