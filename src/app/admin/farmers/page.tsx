import { Suspense } from "react";
import Link from "next/link";
import { PageTitle, Panel, Tag, filterField, seenText, shortDay, smallButton, smallQuietButton } from "@/components/admin/ui";
import { ANIMAL_TYPES, TYPE_LABELS } from "@/lib/animals";
import { NOT_ACTIVE_DAYS, PER_PAGE, STATUSES, listFarmers, readFilters, type FarmerFilters } from "@/lib/admin/farmers";
import { addDays } from "@/lib/admin/periods";
import { requireStaff } from "@/lib/admin/staff";
import { NIGERIAN_STATES, OUTSIDE_NIGERIA } from "@/lib/states";

// Every farmer, newest first. Phone numbers are shown with their middle hidden; the whole number
// is only on the farmer's own page, and opening it is written to the History.

export default function FarmersPage({ searchParams }: PageProps<"/admin/farmers">) {
  return (
    <>
      <PageTitle title="Farmers">Search by name, phone, email or animal name. Open a farmer to help them.</PageTitle>
      <Suspense fallback={<Panel>Loading…</Panel>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const DONE: Record<string, string> = { deleted: "The account is deleted. It is in the History.", missing: "That farmer is not there any more." };

async function Content({ searchParams }: { searchParams: PageProps<"/admin/farmers">["searchParams"] }) {
  await requireStaff({ path: "/admin/farmers" });
  const sp = await searchParams;
  const f = readFilters(sp);
  const done = typeof sp.done === "string" ? DONE[sp.done] : undefined;
  const list = await listFarmers(f);
  const filtered = !!(f.q || f.state || f.type || f.status !== "all");
  const href = (extra: Partial<FarmerFilters>) => {
    const all = { ...f, ...extra };
    const q = new URLSearchParams();
    if (all.q) q.set("q", all.q);
    if (all.state) q.set("state", all.state);
    if (all.type) q.set("type", all.type);
    if (all.status !== "all") q.set("status", all.status);
    if (all.page > 1) q.set("page", String(all.page));
    return `/admin/farmers${q.size ? `?${q}` : ""}`;
  };
  // "Not active" needs 14 counted days.
  const inactiveFrom = list.counting ? addDays(list.counting.whole, NOT_ACTIVE_DAYS - 1) : null;

  return (
    <div className="space-y-5">
      {done && (
        <p role="status" className="rounded-2xl border-2 border-brand-200 bg-brand-50 p-4 text-lg font-medium">
          {done}
        </p>
      )}
      <Panel>
        <form method="get" className="grid gap-3 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_auto_auto] xl:items-end">
          <label className="block md:col-span-2 xl:col-span-1">
            <span className="mb-1 block text-base font-bold">Search</span>
            <input type="search" name="q" defaultValue={f.q} placeholder="Name, phone, email or animal" className={filterField} />
          </label>
          <label className="block">
            <span className="mb-1 block text-base font-bold">State</span>
            <select name="state" defaultValue={f.state} className={filterField}>
              <option value="">Any state</option>
              {NIGERIAN_STATES.map((s) => (
                <option key={s}>{s}</option>
              ))}
              <option>{OUTSIDE_NIGERIA}</option>
              <option value="none">Not given</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-base font-bold">Animal</span>
            <select name="type" defaultValue={f.type} className={filterField}>
              <option value="">Any animal</option>
              {ANIMAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t].many}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-base font-bold">Show</span>
            <select name="status" defaultValue={f.status} className={filterField}>
              {Object.entries(STATUSES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={smallButton}>
            Find
          </button>
          {filtered && (
            <Link href="/admin/farmers" className={smallQuietButton}>
              Clear
            </Link>
          )}
        </form>
        {f.status === "inactive" && (
          <p className="mt-3 text-base text-muted">
            {!list.counting
              ? "Visits are not counted yet, so everyone shows here."
              : inactiveFrom && inactiveFrom > list.today
                ? `Visits are counted since ${shortDay(list.counting.since)}, so this list is only right from ${shortDay(inactiveFrom)}.`
                : `Did not open Bredda in the last ${NOT_ACTIVE_DAYS} days.`}
          </p>
        )}
      </Panel>

      <p className="text-lg font-bold text-ink" role="status">
        {list.total === 1 ? "1 farmer" : `${list.total.toLocaleString("en-NG")} farmers`}
        {list.pages > 1 && <span className="font-medium text-muted"> · page {f.page} of {list.pages}</span>}
      </p>

      {list.farmers.length > 0 && (
        <Panel className="!p-0">
          <div aria-hidden className="hidden grid-cols-[2fr_1fr_0.7fr_1fr_1fr_0.8fr] gap-4 border-b border-line px-6 py-3 text-base font-bold text-muted lg:grid">
            <span>Farmer</span>
            <span>State</span>
            <span>Animals</span>
            <span>Joined</span>
            <span>Last seen</span>
            <span>Late jobs</span>
          </div>
          <ul aria-label="Farmers" className="divide-y divide-line">
            {list.farmers.map((r) => (
              <li key={r.id}>
                {/* No prefetch: opening a farmer is written to the History, so only a real tap opens one. */}
                <Link
                  href={`/admin/farmers/${r.id}`}
                  prefetch={false}
                  className="grid gap-1 px-4 py-4 active:bg-brand-50 lg:grid-cols-[2fr_1fr_0.7fr_1fr_1fr_0.8fr] lg:items-center lg:gap-4 lg:px-6 lg:hover:bg-brand-50/60"
                >
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={`break-words text-lg font-bold ${r.name ? "text-ink" : "text-muted"}`}>{r.name ?? "No name"}</span>
                      {r.blocked && <Tag tone="red">Blocked</Tag>}
                      {r.locked && <Tag tone="amber">PIN locked</Tag>}
                      {r.test && <Tag tone="plain">Test</Tag>}
                    </span>
                    <span className="block break-words text-base text-muted">{r.contact}</span>
                  </span>
                  <Cell label="State">{r.state ?? <span className="text-muted">Not given</span>}</Cell>
                  <Cell label="Animals">{r.animals}</Cell>
                  <Cell label="Joined">{shortDay(r.joined, true)}</Cell>
                  <Cell label="Last seen">{seenText(r.lastSeen, list.today, list.counting?.since ?? null)}</Cell>
                  <Cell label="Late jobs">
                    {r.late ? <span className="font-bold text-red-800">{r.late} late</span> : <span className="text-muted">None</span>}
                  </Cell>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {list.farmers.length === 0 && <Panel>{filtered ? "Nobody matches. Try fewer filters." : "No farmers yet."}</Panel>}

      {list.pages > 1 && (
        <nav aria-label="Pages" className="flex gap-3">
          {f.page > 1 && (
            <Link href={href({ page: f.page - 1 })} className={smallQuietButton}>
              Newer
            </Link>
          )}
          {f.page < list.pages && (
            <Link href={href({ page: f.page + 1 })} className={smallQuietButton}>
              Older
            </Link>
          )}
        </nav>
      )}
      <p className="text-base text-muted">{PER_PAGE} farmers per page. Phone numbers show in full only on the farmer&apos;s page.</p>
    </div>
  );
}

/** One value: labelled on a phone, a column on a laptop. */
function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="flex gap-2 text-lg text-ink lg:block">
      <span className="text-base text-muted lg:hidden">{label}:</span>
      {children}
    </span>
  );
}
