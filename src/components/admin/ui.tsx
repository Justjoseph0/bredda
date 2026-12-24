// Small building blocks for admin pages, in Bredda's look.

export const lagosTime = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(d);

export function PageTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-3xl font-extrabold tracking-tight text-ink lg:text-4xl">{title}</h1>
      {children && <p className="mt-2 max-w-2xl text-lg text-muted">{children}</p>}
    </div>
  );
}

export function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-3xl bg-white p-4 shadow-card ring-1 ring-black/[0.03] lg:p-6 ${className}`}>{children}</section>;
}

/** A labelled select or input for filter bars. */
export const filterField = "h-12 w-full rounded-2xl border-2 border-line bg-white px-3 text-lg text-ink focus:border-brand-700 focus:outline-none focus:ring-4 focus:ring-brand-100";
export const smallButton =
  "inline-flex h-12 items-center justify-center rounded-2xl bg-action px-5 text-lg font-bold text-paper active:bg-action-press";
export const smallQuietButton =
  "inline-flex h-12 items-center justify-center rounded-2xl border-2 border-line bg-white px-5 text-lg font-bold text-brand-800 active:bg-brand-50";
