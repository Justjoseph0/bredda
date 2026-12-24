import { Suspense } from "react";
import Link from "next/link";
import { PageTitle, Panel } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/staff";
import { overview, type CameBack, type Compared, type Overview, type Share } from "@/lib/admin/overview";
import { PERIOD_LABELS, PERIOD_ORDER, toPeriod, type PeriodKey } from "@/lib/admin/periods";

// How Bredda is doing: farmers first, then what they recorded, then how things stand right now.

export default function AdminHome({ searchParams }: PageProps<"/admin">) {
  return (
    <>
      <PageTitle title="Overview">How many farmers use Bredda, and what they record. Lagos time.</PageTitle>
      <Suspense fallback={<Panel>Loading…</Panel>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const day = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const n = (v: number) => v.toLocaleString("en-NG");
const pct = (part: number, whole: number) => Math.round((part / whole) * 100);
const plural = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v === 1 ? one : many}`;

/** What the earlier number is called: "yesterday by this time", "the 7 days before". */
const BEFORE: Record<PeriodKey, string> = { today: "yesterday by this time", "7": "the 7 days before", "30": "the 30 days before" };

async function Content({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  await requireStaff({ path: "/admin" });
  const sp = await searchParams;
  const period = toPeriod(Array.isArray(sp.p) ? sp.p[0] : sp.p);
  const o = await overview(period);
  const before = BEFORE[period];

  return (
    <div className="space-y-8">
      <PeriodTabs period={period} />

      <section aria-labelledby="farmers-h" className="space-y-3">
        <h2 id="farmers-h" className="text-xl font-extrabold text-ink">Farmers</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <ActiveCard o={o} before={before} />
          <Stat id="new" big label="New farmers" value={o.newFarmers} before={before} />
          <AddedAnimalCard o={o} before={before} />
          <CameBackCard o={o} before={before} />
        </div>
      </section>

      <section aria-labelledby="records-h" className="space-y-3">
        <h2 id="records-h" className="text-xl font-extrabold text-ink">What farmers recorded</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat id="animals" label="Animals added" value={o.animals} before={before} />
          <Stat id="crossings" label="Crossings" value={o.crossings} before={before} />
          <Stat id="births" label="Births" value={o.births} before={before} />
          <Stat id="jobs-done" label="Jobs done" value={o.jobsDone} before={before} />
        </div>
      </section>

      <section aria-labelledby="now-h" className="space-y-3">
        <h2 id="now-h" className="text-xl font-extrabold text-ink">Right now</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Card id="farmers" label="Farmers in total" main={n(o.farmers)} />
          <Card
            id="phones"
            label="Phones with reminders on"
            main={n(o.phones.phones)}
            lines={[
              `from ${plural(o.phones.farmers, "farmer")}`,
              `${n(o.phones.added.now)} turned on in this period, ${trend(o.phones.added.now, o.phones.added.before)} ${before}`,
            ]}
          />
          <Card
            id="late"
            label="Jobs late"
            main={n(o.lateJobs.jobs)}
            lines={[o.lateJobs.jobs ? `for ${plural(o.lateJobs.farmers, "farmer")}` : "Nobody is behind"]}
          />
        </div>
      </section>

      <Panel>
        <ul className="space-y-2 text-base text-muted">
          <li>
            Each number is compared with {before}. Records count when they were saved in Bredda, not the date the farmer gave.
          </li>
          <li>
            {o.counting
              ? `Visits are counted since ${day(o.counting.since)}: Bredda did not save them before.`
              : "Visits are not counted yet: counting starts the next time a farmer opens Bredda."}
          </li>
          <li>
            {o.testAccounts
              ? `${plural(o.testAccounts, "test account")} left out (ADMIN_TEST_ACCOUNTS).`
              : "No test accounts are left out. List them in ADMIN_TEST_ACCOUNTS."}
          </li>
        </ul>
      </Panel>
    </div>
  );
}

function PeriodTabs({ period }: { period: PeriodKey }) {
  return (
    <nav aria-label="Period" className="flex w-full gap-1 rounded-2xl bg-white p-1 shadow-card ring-1 ring-black/[0.03] sm:w-auto sm:inline-flex">
      {PERIOD_ORDER.map((p) => (
        <Link
          key={p}
          href={p === "7" ? "/admin" : `/admin?p=${p}`}
          aria-current={p === period ? "page" : undefined}
          className={`flex h-12 flex-1 items-center justify-center whitespace-nowrap rounded-xl px-2 text-lg font-bold sm:flex-none sm:px-5 ${
            p === period ? "bg-action text-paper" : "text-brand-800 active:bg-brand-50"
          }`}
        >
          {PERIOD_LABELS[p]}
        </Link>
      ))}
    </nav>
  );
}

/** "up from", "down from" or "the same as". */
const direction = (now: number, before: number) => (now > before ? "up from" : now < before ? "down from" : "the same as");

/** "up from 8", "down from 15", "the same as" (followed by what it is compared with). */
function trend(now: number, before: number | null): string {
  if (before === null) return "";
  return now === before ? direction(now, before) : `${direction(now, before)} ${n(before)}`;
}

function Card({
  id,
  label,
  main,
  aside,
  lines = [],
  big = false,
  data = {},
}: {
  id: string;
  label: string;
  main: string;
  aside?: string;
  lines?: string[];
  big?: boolean;
  data?: Record<string, string | number>;
}) {
  const attrs = Object.fromEntries(Object.entries(data).map(([k, v]) => [`data-${k}`, String(v)]));
  return (
    <div data-stat={id} {...attrs} className="min-w-0 rounded-3xl bg-white p-4 shadow-card ring-1 ring-black/[0.03] lg:p-5">
      <h3 className="text-base font-bold text-muted">{label}</h3>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className={`font-extrabold tracking-tight text-ink ${big ? "text-5xl" : "text-4xl"}`}>{main}</span>
        {aside && <span className="text-lg font-bold text-ink">{aside}</span>}
      </p>
      {lines.filter(Boolean).map((l) => (
        <p key={l} className="mt-1 text-base text-muted">
          {l}
        </p>
      ))}
    </div>
  );
}

/** A number for the period, with the one before: "12", "up from 8 the 7 days before". */
function Stat({ id, label, value, before, big = false }: { id: string; label: string; value: Compared; before: string; big?: boolean }) {
  return (
    <Card
      id={id}
      big={big}
      label={label}
      main={n(value.now)}
      lines={[`${trend(value.now, value.before)} ${before}`]}
      data={{ now: value.now, before: value.before ?? "" }}
    />
  );
}

/** Shown in place of a number while not every day it needs was counted. */
function NotYet({ id, label, since, on, big }: { id: string; label: string; since: string | undefined; on: string; big?: boolean }) {
  return (
    <div data-stat={id} data-ready="no" className="min-w-0 rounded-3xl bg-white p-4 shadow-card ring-1 ring-black/[0.03] lg:p-5">
      <h3 className="text-base font-bold text-muted">{label}</h3>
      <p className={`mt-1 font-extrabold text-ink ${big ? "text-2xl" : "text-xl"}`}>{since ? `Counting since ${day(since)}` : "Not counted yet"}</p>
      <p className="mt-1 text-base text-muted">First full number on {day(on)}.</p>
    </div>
  );
}

function ActiveCard({ o, before }: { o: Overview; before: string }) {
  const label = "Active farmers";
  if (!o.active.ready) return <NotYet id="active" big label={label} since={o.counting?.since} on={o.active.on} />;
  const { now, before: was } = o.active.value;
  return (
    <Card
      id="active"
      big
      label={label}
      main={n(now)}
      lines={[
        "opened Bredda in this period",
        o.farmers ? `${pct(now, o.farmers)}% of all farmers (${n(now)} of ${n(o.farmers)})` : "",
        was === null ? `Counting since ${day(o.counting!.since)}: nothing to compare with until ${day(o.active.beforeOn!)}.` : `${trend(now, was)} ${before}`,
      ]}
      data={{ now, before: was ?? "" }}
    />
  );
}

function AddedAnimalCard({ o, before }: { o: Overview; before: string }) {
  const { now, before: was } = o.addedAnimal;
  const p = (s: Share) => pct(s.yes, s.of);
  return (
    <Card
      id="added-animal"
      big
      label="Added an animal"
      main={now.of ? `${p(now)}%` : "–"}
      aside={now.of ? `(${n(now.yes)} of ${n(now.of)})` : undefined}
      lines={[
        now.of ? "of the new farmers, saved at least one animal" : "No new farmers in this period",
        !was.of
          ? `Nobody to compare with ${before}.`
          : `${now.of ? direction(p(now), p(was)) : "was"} ${p(was)}% (${n(was.yes)} of ${n(was.of)}) ${before}, by the same point`,
      ]}
      data={{ yes: now.yes, of: now.of, "before-yes": was.yes, "before-of": was.of }}
    />
  );
}

function CameBackCard({ o, before }: { o: Overview; before: string }) {
  const label = "Came back after week 1";
  if (!o.cameBack.ready) return <NotYet id="came-back" big label={label} since={o.counting?.since} on={o.cameBack.on} />;
  const { now, before: was } = o.cameBack.value;
  const share = (c: CameBack) => (c.of ? `${pct(c.back, c.of)}% (${n(c.back)} of ${n(c.of)})` : "nobody to count");
  const joined =
    o.cameBackJoined.first === o.cameBackJoined.last
      ? `joined on ${day(o.cameBackJoined.first)}`
      : `joined ${day(o.cameBackJoined.first)} to ${day(o.cameBackJoined.last)}`;
  return (
    <Card
      id="came-back"
      big
      label={label}
      main={now.of ? `${pct(now.back, now.of)}%` : "–"}
      aside={now.of ? `(${n(now.back)} of ${n(now.of)})` : undefined}
      lines={[
        `opened Bredda in their second week · farmers who ${joined}`,
        was === null
          ? `Counting since ${day(o.counting!.since)}: nothing to compare with until ${day(o.cameBack.beforeOn!)}.`
          : !was.of
            ? `Nobody to compare with ${before}.`
            : `${now.of ? direction(pct(now.back, now.of), pct(was.back, was.of)) : "was"} ${share(was)} ${before}`,
      ]}
      data={{ back: now.back, of: now.of, "before-back": was?.back ?? "", "before-of": was?.of ?? "" }}
    />
  );
}
