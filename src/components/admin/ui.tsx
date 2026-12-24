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

export const shortDay = (iso: string, withYear = false) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** "Today", "Yesterday", "5 days ago", "3 Dec". `since`: when visits started being counted. */
export function seenText(iso: string | null, today: string, since: string | null): string {
  if (!iso) return since ? `Not since ${shortDay(since)}` : "Not counted yet";
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return shortDay(iso, true);
}

export function Tag({ tone, children }: { tone: "red" | "amber" | "plain"; children: React.ReactNode }) {
  const tones = {
    red: "bg-red-100 text-red-900",
    amber: "bg-accent-100 text-accent-900",
    plain: "bg-paper-muted text-ink",
  };
  return <span className={`rounded-full px-2.5 py-0.5 text-sm font-bold ${tones[tone]}`}>{children}</span>;
}
