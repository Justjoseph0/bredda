import { Suspense } from "react";
import Link from "next/link";
import { PageTitle, Panel, filterField, lagosTime, smallButton, smallQuietButton } from "@/components/admin/ui";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/admin/staff";

// Who did what and when. Read-only: the database refuses any change or delete.

const PER_PAGE = 50;

/** Plain-English names for what staff did. */
export const ACTION_LABELS: Record<string, string> = {
  signed_in: "Signed in",
  signed_in_again: "Signed in again (for a risky action)",
  signed_out: "Signed out",
  viewed_farmer: "Opened a farmer's page",
  unlocked_pin: "Unlocked a PIN",
  logged_out_phones: "Logged out a farmer's phones",
  blocked: "Blocked a farmer",
  unblocked: "Unblocked a farmer",
  deleted_account: "Deleted an account",
  refused_delete: "Tried to delete an account (not allowed)",
  message_test: "Sent a message to themselves (test)",
  message_sent: "Sent a message to farmers",
  message_scheduled: "Scheduled a message to farmers",
  message_cancelled: "Cancelled a scheduled message",
  refused_message_everyone: "Tried to message everyone (not allowed)",
};
const label = (action: string) => ACTION_LABELS[action] ?? action.replace(/_/g, " ");

export default function HistoryPage({ searchParams }: PageProps<"/admin/history">) {
  return (
    <>
      <PageTitle title="History">Who did what, and when. Nobody can change or delete it.</PageTitle>
      <Suspense fallback={<Panel>Loading…</Panel>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/admin/history">["searchParams"] }) {
  await requireStaff({ path: "/admin/history" });
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const who = one(sp.who);
  const action = one(sp.action);
  const before = one(sp.before);

  // The filter lists and the rows do not depend on each other: one round trip.
  const [people, actions, rows] = await Promise.all([
    prisma.adminAudit.findMany({ distinct: ["staffEmail"], select: { staffEmail: true }, orderBy: { staffEmail: "asc" } }),
    prisma.adminAudit.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } }),
    prisma.adminAudit.findMany({
      where: { ...(who ? { staffEmail: who } : {}), ...(action ? { action } : {}) },
      orderBy: [{ at: "desc" }, { id: "desc" }],
      take: PER_PAGE + 1,
      ...(before ? { cursor: { id: before }, skip: 1 } : {}),
    }),
  ]);
  const more = rows.length > PER_PAGE;
  const shown = rows.slice(0, PER_PAGE);
  // Farmers still there get a link to their page; deleted ones keep only their masked label.
  const ids = [...new Set(shown.map((r) => r.farmerId).filter((x): x is string => !!x))];
  const still = new Set((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((u) => u.id));
  const query = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ ...(who ? { who } : {}), ...(action ? { action } : {}), ...extra });
    return `/admin/history${q.size ? `?${q}` : ""}`;
  };

  return (
    <div className="space-y-5">
      <Panel>
        <form method="get" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
          <label className="block">
            <span className="mb-1 block text-base font-bold">Person</span>
            <select name="who" defaultValue={who} className={filterField}>
              <option value="">Everyone</option>
              {people.map((p) => (
                <option key={p.staffEmail}>{p.staffEmail}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-base font-bold">What</span>
            <select name="action" defaultValue={action} className={filterField}>
              <option value="">Everything</option>
              {actions.map((a) => (
                <option key={a.action} value={a.action}>
                  {label(a.action)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={smallButton}>
            Show
          </button>
          {(who || action) && (
            <Link href="/admin/history" className={smallQuietButton}>
              Clear
            </Link>
          )}
        </form>
      </Panel>

      <Panel className="!p-0">
        {shown.length === 0 ? (
          <p className="p-6 text-lg text-muted">Nothing yet.</p>
        ) : (
          <ol aria-label="History" className="divide-y divide-line">
            {shown.map((r) => (
              <li key={r.id} className="grid gap-1 px-4 py-4 lg:grid-cols-[13rem_1fr_1.2fr] lg:gap-4 lg:px-6">
                <time dateTime={r.at.toISOString()} className="text-base font-bold text-muted">
                  {lagosTime(r.at)}
                </time>
                <p className="min-w-0 break-words text-lg">
                  <span className="font-bold text-ink">{r.staffEmail}</span>{" "}
                  <span className="text-base text-muted">({r.staffRole === "OWNER" ? "owner" : "support"})</span>
                </p>
                <p className="min-w-0 break-words text-lg text-ink">
                  {label(r.action)}
                  {r.farmerLabel &&
                    (r.farmerId && still.has(r.farmerId) ? (
                      <>
                        {" · "}
                        <Link href={`/admin/farmers/${r.farmerId}`} prefetch={false} className="font-bold text-brand-800 underline decoration-2 underline-offset-4">
                          {r.farmerLabel}
                        </Link>
                      </>
                    ) : (
                      <span className="font-bold"> · {r.farmerLabel}</span>
                    ))}
                  {r.details && <span className="block text-base text-muted">{r.details}</span>}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Panel>
      {more && (
        <Link href={query({ before: shown[shown.length - 1].id })} className={smallQuietButton}>
          Older
        </Link>
      )}
    </div>
  );
}
