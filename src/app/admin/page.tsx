import { Suspense } from "react";
import Link from "next/link";
import { Columns, Line, PairedColumns, Sparkline } from "@/components/admin/charts";
import { AlertIcon, ArrowRightIcon, MessagesIcon, SearchIcon } from "@/components/admin/icons";
import { Panel } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/staff";
import { overview, type CameBack, type Compared, type Overview, type Share } from "@/lib/admin/overview";
import { needsAttention, overviewSeries, recentFeed, type Attention, type FeedItem } from "@/lib/admin/overview-extra";
import { PERIOD_LABELS, PERIOD_ORDER, toPeriod, type PeriodKey } from "@/lib/admin/periods";

// How Bredda is doing: what needs attention, the farmer numbers, charts over time, what just
// happened, and quick ways to send a message or find a farmer. Lagos time; test accounts left out.

export default function AdminHome({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense fallback={<Panel>Loading…</Panel>}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

const card = "rounded-3xl bg-white shadow-card ring-1 ring-black/[0.03]";
const day = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const longDay = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const n = (v: number) => v.toLocaleString("en-NG");
const pct = (part: number, whole: number) => Math.round((part / whole) * 100);
const plural = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v === 1 ? one : many}`;
const ago = (at: Date, now: number) => {
  const m = Math.max(0, Math.round((now - at.getTime()) / 60_000));
  if (m < 60) return m <= 1 ? "just now" : `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
};

/** What the earlier number is called: "yesterday by this time", "the 7 days before". */
const BEFORE: Record<PeriodKey, string> = { today: "yesterday by this time", "7": "the 7 days before", "30": "the 30 days before" };
/** The charts: the last 14 days, or 30 for the 30-day view. */
const CHART_DAYS: Record<PeriodKey, number> = { today: 14, "7": 14, "30": 30 };

async function Content({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  await requireStaff({ path: "/admin" });
  const sp = await searchParams;
  const period = toPeriod(Array.isArray(sp.p) ? sp.p[0] : sp.p);
  const o = await overview(period);
  const [series, attention, feed] = await Promise.all([overviewSeries(o.today, CHART_DAYS[period], o.counting?.since ?? null), needsAttention(o.today), recentFeed(8)]);
  const before = BEFORE[period];
  const now = new Date().getTime();
  const days = CHART_DAYS[period];

  return (
    <div className="space-y-6">
      {/* Title, quick actions */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-base font-bold uppercase tracking-wide text-muted">{longDay(o.today)} · Lagos time</p>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink lg:text-4xl">Overview</h1>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <form action="/admin/farmers" className="relative sm:w-80">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-muted" />
            <input
              name="q"
              type="search"
              placeholder="Find a farmer: name or phone"
              aria-label="Find a farmer"
              className="h-12 w-full rounded-2xl border-2 border-line bg-white pr-3 pl-11 text-lg text-ink focus:border-brand-700 focus:outline-none focus:ring-4 focus:ring-brand-100"
            />
          </form>
          <Link href="/admin/messages" className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-action px-5 text-lg font-bold text-paper active:bg-action-press">
            <MessagesIcon className="h-5 w-5" />
            Send a message
          </Link>
        </div>
      </div>

      <PeriodTabs period={period} />

      {/* Phone: what needs doing comes before the numbers. */}
      <div className="xl:hidden">
        <NeedsAttention items={attention} />
      </div>

      {/* Farmers: four numbers */}
      <section aria-label="Farmers" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <ActiveCard o={o} before={before} trend={series.active.slice(-14).map((d) => d.value)} />
        <Tile
          id="new"
          label="New farmers"
          main={n(o.newFarmers.now)}
          change={change(o.newFarmers.now, o.newFarmers.before, `${n(o.newFarmers.before ?? 0)} ${before}`)}
          trend={series.newFarmers.slice(-14).map((d) => d.value)}
          data={{ now: o.newFarmers.now, before: o.newFarmers.before ?? "" }}
        />
        <CameBackCard o={o} before={before} />
        <AddedAnimalCard o={o} before={before} />
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid min-w-0 gap-6">
          <ChartCard
            title="Active farmers"
            sub={
              !series.active.length
                ? "Counting starts the next time a farmer opens Bredda"
                : series.active.length < days
                  ? `Opened Bredda that day · since ${day(series.active[0].date)}, when counting started`
                  : `Opened Bredda that day · last ${days} days`
            }
          >
            {series.active.length ? <Line data={series.active} label="active farmers" /> : <Empty>No visits counted yet.</Empty>}
          </ChartCard>
          <ChartCard title="New farmers" sub={`Joined that day · last ${days} days · today is not over`}>
            <Columns data={series.newFarmers} label="new farmers" partialLast />
          </ChartCard>
          <ChartCard title="Crossings and births" sub={`Saved in Bredda that day · last ${days} days`}>
            <PairedColumns data={series.breeding} a="Crossings" b="Births" />
          </ChartCard>

          <section aria-labelledby="records-h" className={`${card} p-5`}>
            <h2 id="records-h" className="text-xl font-extrabold text-ink">What farmers recorded</h2>
            <p className="mb-3 text-base text-muted">In this period, compared with {before}</p>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
              <Small id="animals" label="Animals added" value={o.animals} />
              <Small id="crossings" label="Crossings" value={o.crossings} />
              <Small id="births" label="Births" value={o.births} />
              <Small id="jobs-done" label="Jobs done" value={o.jobsDone} />
            </div>
          </section>

          <section aria-labelledby="now-h" className={`${card} p-5`}>
            <h2 id="now-h" className="mb-3 text-xl font-extrabold text-ink">Right now</h2>
            <div className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
              <Now id="farmers" label="Farmers in total" main={n(o.farmers)} />
              <Now
                id="phones"
                label="Phones with reminders on"
                main={n(o.phones.phones)}
                lines={[`from ${plural(o.phones.farmers, "farmer")}`, `${n(o.phones.added.now)} turned on in this period`]}
              />
              <Now id="late" label="Jobs late" main={n(o.lateJobs.jobs)} lines={[o.lateJobs.jobs ? `for ${plural(o.lateJobs.farmers, "farmer")}` : "Nobody is behind"]} />
            </div>
          </section>

          <ul className="space-y-1 px-1 text-base text-muted">
            <li>Each number is compared with {before}. Records count when they were saved in Bredda, not the date the farmer gave.</li>
            <li>
              {o.counting
                ? `Visits are counted since ${day(o.counting.since)}: Bredda did not save them before.`
                : "Visits are not counted yet: counting starts the next time a farmer opens Bredda."}
            </li>
            <li>{o.testAccounts ? `${plural(o.testAccounts, "test account")} left out (ADMIN_TEST_ACCOUNTS).` : "No test accounts are left out. List them in ADMIN_TEST_ACCOUNTS."}</li>
          </ul>
        </div>

        <div className="min-w-0 space-y-6">
          <div className="hidden xl:block">
            <NeedsAttention items={attention} />
          </div>
          <Feed items={feed} now={now} />
        </div>
      </div>
    </div>
  );
}

function PeriodTabs({ period }: { period: PeriodKey }) {
  return (
    <nav aria-label="Period" className="flex w-full gap-1 rounded-2xl bg-white p-1 shadow-card ring-1 ring-black/[0.03] sm:inline-flex sm:w-auto">
      {PERIOD_ORDER.map((p) => (
        <Link
          key={p}
          href={p === "7" ? "/admin" : `/admin?p=${p}`}
          aria-current={p === period ? "page" : undefined}
          className={`flex h-12 flex-1 items-center justify-center whitespace-nowrap rounded-xl px-2 text-lg font-bold sm:flex-none sm:px-5 ${
            p === period ? "bg-brand-950 text-white" : "text-brand-800 active:bg-brand-50"
          }`}
        >
          {PERIOD_LABELS[p]}
        </Link>
      ))}
    </nav>
  );
}

type Change = { dir: "up" | "down" | "same" | null; text: string };

/** "up from 8 the 7 days before", "down from 75% (15 of 20) …", "the same as …". */
function change(now: number, before: number | null, was: string): Change {
  if (before === null) return { dir: null, text: "" };
  if (now === before) return { dir: "same", text: `the same as ${was}` };
  return { dir: now > before ? "up" : "down", text: `${now > before ? "up" : "down"} from ${was}` };
}

const ARROWS = { up: { mark: "▲", tone: "text-pregnant" }, down: { mark: "▼", tone: "text-red-800" }, same: { mark: "=", tone: "text-muted" } } as const;

/** One of the four farmer numbers: label, the number (and its share), a trend line, and the change. */
function Tile({
  id,
  label,
  main,
  aside,
  change: c,
  trend,
  lines = [],
  data,
}: {
  id: string;
  label: string;
  main: string;
  aside?: string;
  change?: Change;
  trend?: number[];
  lines?: string[];
  data: Record<string, string | number>;
}) {
  const attrs = Object.fromEntries(Object.entries(data).map(([k, v]) => [`data-${k}`, String(v)]));
  return (
    <div data-stat={id} {...attrs} className={`${card} min-w-0 p-5`}>
      <h3 className="text-base font-bold text-muted">{label}</h3>
      <div className="mt-1 flex items-end justify-between gap-3">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-4xl font-extrabold tracking-tight text-ink">{main}</span>
          {aside && <span className="text-lg font-bold text-ink">{aside}</span>}
        </p>
        {trend && trend.length > 1 && <Sparkline values={trend} />}
      </div>
      {c && c.dir && (
        <p className="mt-1 text-base font-semibold">
          <span className={ARROWS[c.dir].tone} aria-hidden>
            {ARROWS[c.dir].mark}
          </span>{" "}
          <span className="text-muted">{c.text}</span>
        </p>
      )}
      {lines.filter(Boolean).map((l) => (
        <p key={l} className="mt-1 text-base text-muted">
          {l}
        </p>
      ))}
    </div>
  );
}

/** Shown in place of a number while not every day it needs was counted. */
function NotYet({ id, label, since, on }: { id: string; label: string; since: string | undefined; on: string }) {
  return (
    <div data-stat={id} data-ready="no" className={`${card} min-w-0 p-5`}>
      <h3 className="text-base font-bold text-muted">{label}</h3>
      <p className="mt-1 text-2xl font-extrabold text-ink">{since ? `Counting since ${day(since)}` : "Not counted yet"}</p>
      <p className="mt-1 text-base text-muted">First full number on {day(on)}.</p>
    </div>
  );
}

function ActiveCard({ o, before, trend }: { o: Overview; before: string; trend: number[] }) {
  const label = "Active farmers";
  if (!o.active.ready) return <NotYet id="active" label={label} since={o.counting?.since} on={o.active.on} />;
  const { now, before: was } = o.active.value;
  return (
    <Tile
      id="active"
      label={label}
      main={n(now)}
      trend={trend}
      change={change(now, was, `${n(was ?? 0)} ${before}`)}
      lines={[
        o.farmers ? `opened Bredda: ${pct(now, o.farmers)}% of all farmers (${n(now)} of ${n(o.farmers)})` : "opened Bredda in this period",
        was === null ? `Counting since ${day(o.counting!.since)}: nothing to compare with until ${day(o.active.beforeOn!)}.` : "",
      ]}
      data={{ now, before: was ?? "" }}
    />
  );
}

function AddedAnimalCard({ o, before }: { o: Overview; before: string }) {
  const { now, before: was } = o.addedAnimal;
  const p = (s: Share) => pct(s.yes, s.of);
  const shareText = (s: Share) => `${p(s)}% (${n(s.yes)} of ${n(s.of)})`;
  return (
    <Tile
      id="added-animal"
      label="Added an animal"
      main={now.of ? `${p(now)}%` : "–"}
      aside={now.of ? `(${n(now.yes)} of ${n(now.of)})` : undefined}
      // What it went down (or up) from, by the same point in the period before.
      change={now.of && was.of ? change(p(now), p(was), `${shareText(was)} ${before}`) : undefined}
      lines={[now.of ? "of the new farmers saved at least one animal" : "No new farmers in this period", now.of && !was.of ? `Nobody to compare with ${before}.` : ""]}
      data={{ yes: now.yes, of: now.of, "before-yes": was.yes, "before-of": was.of }}
    />
  );
}

function CameBackCard({ o, before }: { o: Overview; before: string }) {
  const label = "Came back after week 1";
  if (!o.cameBack.ready) return <NotYet id="came-back" label={label} since={o.counting?.since} on={o.cameBack.on} />;
  const { now, before: was } = o.cameBack.value;
  const share = (c: CameBack) => `${pct(c.back, c.of)}% (${n(c.back)} of ${n(c.of)})`;
  const joined =
    o.cameBackJoined.first === o.cameBackJoined.last
      ? `joined on ${day(o.cameBackJoined.first)}`
      : `joined ${day(o.cameBackJoined.first)} to ${day(o.cameBackJoined.last)}`;
  return (
    <Tile
      id="came-back"
      label={label}
      main={now.of ? `${pct(now.back, now.of)}%` : "–"}
      aside={now.of ? `(${n(now.back)} of ${n(now.of)})` : undefined}
      change={now.of && was && was.of ? change(pct(now.back, now.of), pct(was.back, was.of), `${share(was)} ${before}`) : undefined}
      lines={[
        `opened Bredda in their second week · farmers who ${joined}`,
        was === null ? `Counting since ${day(o.counting!.since)}: nothing to compare with until ${day(o.cameBack.beforeOn!)}.` : was.of ? "" : `Nobody to compare with ${before}.`,
      ]}
      data={{ back: now.back, of: now.of, "before-back": was?.back ?? "", "before-of": was?.of ?? "" }}
    />
  );
}

function Small({ id, label, value }: { id: string; label: string; value: Compared }) {
  const c = change(value.now, value.before, n(value.before ?? 0));
  return (
    <div data-stat={id} data-now={value.now} data-before={value.before ?? ""}>
      <h3 className="text-base font-bold text-muted">{label}</h3>
      <p className="text-2xl font-extrabold text-ink">{n(value.now)}</p>
      {c.dir && (
        <p className="text-base">
          <span className={ARROWS[c.dir].tone} aria-hidden>
            {ARROWS[c.dir].mark}
          </span>{" "}
          <span className="text-muted">{c.text}</span>
        </p>
      )}
    </div>
  );
}

function Now({ id, label, main, lines = [] }: { id: string; label: string; main: string; lines?: string[] }) {
  return (
    <div data-stat={id}>
      <h3 className="text-base font-bold text-muted">{label}</h3>
      <p className="text-3xl font-extrabold text-ink">{main}</p>
      {lines.map((l) => (
        <p key={l} className="text-base text-muted">
          {l}
        </p>
      ))}
    </div>
  );
}

function ChartCard({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={`${card} min-w-0 p-5`}>
      <h2 className="text-xl font-extrabold text-ink">{title}</h2>
      <p className="mb-3 text-base text-muted">{sub}</p>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-2xl bg-cream p-4 text-base text-muted">{children}</p>;

const TONES = {
  critical: { box: "bg-red-50 ring-red-200", icon: "bg-red-800 text-white", word: "Urgent" },
  serious: { box: "bg-brand-50 ring-brand-200", icon: "bg-brand-700 text-white", word: "Today" },
  warning: { box: "bg-accent-50 ring-accent-200", icon: "bg-accent-400 text-action", word: "Check" },
} as const;

function NeedsAttention({ items }: { items: Attention[] }) {
  return (
    <section aria-label="Needs attention" className={`${card} p-5`}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl font-extrabold text-ink">Needs attention</h2>
        {items.length > 0 && <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-sm font-bold text-red-900">{items.length}</span>}
      </div>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 rounded-2xl bg-cream p-3 text-base text-ink">
          <span className="text-pregnant" aria-hidden>
            ✓
          </span>
          Nothing needs you now: the daily jobs ran, phones show messages, no birth is very late.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((a) => {
            const t = TONES[a.tone];
            return (
              <li key={a.key} className={`rounded-2xl p-3 ring-1 ${t.box}`}>
                <div className="flex gap-3">
                  <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${t.icon}`}>
                    <AlertIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-base font-extrabold text-ink">
                      <span className="sr-only">{t.word}: </span>
                      {a.title}
                    </p>
                    <p className="text-base text-muted">{a.detail}</p>
                    {a.href && (
                      <Link href={a.href} className="mt-1 inline-flex items-center gap-1 text-base font-bold text-brand-800 underline decoration-2 underline-offset-4">
                        {a.action} <ArrowRightIcon />
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const DOTS = { farmer: "bg-brand-700", animal: "bg-accent-500", breeding: "bg-pregnant", admin: "bg-action" } as const;

function Feed({ items, now }: { items: FeedItem[]; now: number }) {
  return (
    <section aria-labelledby="feed-h" className={`${card} p-5`}>
      <h2 id="feed-h" className="mb-3 text-xl font-extrabold text-ink">What just happened</h2>
      {items.length === 0 ? (
        <p className="text-base text-muted">Nothing yet. New farmers, animals and records show here as they happen.</p>
      ) : (
        <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[7px] before:w-0.5 before:bg-line">
          {items.map((f, i) => (
            <li key={i} className="relative pl-6">
              <span className={`absolute top-1.5 left-0 h-4 w-4 rounded-full ring-4 ring-white ${DOTS[f.kind]}`} aria-hidden />
              <p className="text-base text-ink">
                {!f.who ? (
                  // Several farmers together: "8 farmers turned on phone reminders".
                  <b className="font-extrabold">{f.what}</b>
                ) : f.href ? (
                  <Link href={f.href} className="font-extrabold hover:underline">
                    {f.who}
                  </Link>
                ) : (
                  <b className="font-extrabold">{f.who}</b>
                )}
                {f.who && ` ${f.what}`}
              </p>
              <p className="text-sm font-semibold text-muted">{ago(f.at, now)}</p>
            </li>
          ))}
        </ol>
      )}
      <Link href="/admin/history" className="mt-4 inline-flex items-center gap-1 text-base font-bold text-brand-800 underline decoration-2 underline-offset-4">
        Staff actions: History <ArrowRightIcon />
      </Link>
    </section>
  );
}
