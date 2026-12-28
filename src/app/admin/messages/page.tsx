import { Suspense } from "react";
import { MessageComposer } from "@/components/admin/MessageComposer";
import { PageTitle, Panel } from "@/components/admin/ui";
import { prisma } from "@/lib/db";
import { ANIMAL_TYPES, TYPE_LABELS, todayInNigeria } from "@/lib/animals";
import { farmerLabel } from "@/lib/admin/farmers";
import { requireStaff } from "@/lib/admin/staff";
import { NIGERIAN_STATES, OUTSIDE_NIGERIA } from "@/lib/states";
import { MESSAGE_PAGES, isQuietTime, messageNumbers, ownAccountIds, slotDate } from "@/lib/farmer-messages";
import { cancelMessage } from "./actions";

// Messages to farmers: write one, send it to yourself first, then to one farmer, a group or
// everyone, now or with the 7am or 6pm reminders. Below: every message with its numbers.

export default function MessagesPage({ searchParams }: PageProps<"/admin/messages">) {
  return (
    <>
      <PageTitle title="Messages">A notification on farmers’ phones, and a message inside Bredda behind the bell for those without notifications.</PageTitle>
      <Suspense fallback={<Panel>Loading…</Panel>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const dayWord = (iso: string, today: string, tomorrow: string) =>
  iso === today ? "Today" : iso === tomorrow ? "Tomorrow" : new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const time = (d: Date) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(d);
const isoOf = (d: Date) => d.toISOString().slice(0, 10);
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

async function Content({ searchParams }: { searchParams: PageProps<"/admin/messages">["searchParams"] }) {
  const staff = await requireStaff({ path: "/admin/messages" });
  const sp = await searchParams;
  const toId = typeof sp.to === "string" ? sp.to : "";
  const today = todayInNigeria();
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const [messages, own, startFarmer] = await Promise.all([
    prisma.adminMessage.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    ownAccountIds(prisma),
    toId ? prisma.user.findUnique({ where: { id: toId }, select: { id: true, name: true, phone: true, googleEmail: true, blockedAt: true } }) : null,
  ]);
  const numbers = await messageNumbers(prisma, messages.map((m) => m.id));
  const slotWord = (t: "MORNING" | "EVENING") => `${dayWord(slotDate(t, today), today, tomorrow)}, ${t === "MORNING" ? "7am" : "6pm"}`;

  return (
    <div className="space-y-6">
      <MessageComposer
        pages={MESSAGE_PAGES.map((p) => ({ value: p.url, label: p.label }))}
        types={ANIMAL_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t].many }))}
        states={[...NIGERIAN_STATES, OUTSIDE_NIGERIA]}
        when={{ MORNING: slotWord("MORNING"), EVENING: slotWord("EVENING") }}
        canEveryone={staff.role === "OWNER"}
        hasOwnAccount={own.length > 0}
        quietNow={isQuietTime()}
        start={startFarmer && !startFarmer.blockedAt ? { id: startFarmer.id, label: farmerLabel(startFarmer) } : undefined}
      />

      <section aria-labelledby="sent-h" className="overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-black/[0.03]">
        <div className="flex flex-col gap-1 p-5 pb-3 lg:flex-row lg:items-end lg:justify-between">
          <h2 id="sent-h" className="text-xl font-extrabold text-ink">Sent and scheduled</h2>
          <p className="max-w-3xl text-base text-muted">
            Phones: notifications the phones’ services took, and how many put it on screen. In Bredda: farmers who can read it behind the bell, and how many did.
          </p>
        </div>
        {messages.length === 0 ? (
          <p className="border-t border-line p-5 text-lg text-muted">No messages yet. The first one you send shows here with its numbers.</p>
        ) : (
          <>
            {/* Laptop: a table */}
            <table className="hidden w-full table-fixed text-left lg:table">
              <colgroup>
                <col className="w-[30%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[15%]" />
                <col className="w-[9%]" />
                <col className="w-[20%]" />
              </colgroup>
              <thead className="border-y border-line bg-cream text-sm font-bold uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-5 py-3">Message</th>
                  <th className="px-3 py-3">To</th>
                  <th className="px-3 py-3">When</th>
                  <th className="px-3 py-3">Phones: sent · shown</th>
                  <th className="px-3 py-3">Tapped</th>
                  <th className="px-5 py-3">In Bredda: farmers · read</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {messages.map((m) => {
                  const x = numbers.get(m.id)!;
                  const waiting = m.status === "SCHEDULED" || m.status === "CANCELLED";
                  return (
                    <tr key={m.id} className="align-top" data-message={m.title}>
                      <td className="px-5 py-4">
                        <p className="text-lg font-extrabold text-ink">
                          {m.title} <Badge status={m.status} test={m.audience === "TEST"} />
                        </p>
                        <p className="truncate text-base text-muted">{m.body}</p>
                      </td>
                      <td className="px-3 py-4 text-base text-ink">{m.toLabel}</td>
                      <td className="px-3 py-4 text-base text-ink">
                        <When m={m} today={today} tomorrow={tomorrow} />
                        {m.status === "SCHEDULED" && (
                          <form action={cancelMessage} className="mt-1">
                            <input type="hidden" name="id" value={m.id} />
                            <button type="submit" className="text-base font-bold text-red-800 underline underline-offset-4">Cancel</button>
                          </form>
                        )}
                      </td>
                      <td className="px-3 py-4">{waiting ? <Dash /> : <Rate part={x.shown} whole={x.phones} unit="phone" />}</td>
                      <td className="px-3 py-4 text-lg font-bold tabular-nums text-ink">{waiting ? <Dash /> : x.tapped}</td>
                      <td className="px-5 py-4">{waiting ? <Dash /> : <Rate part={x.read} whole={x.inBredda} unit="farmer" />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {/* Phone: cards */}
            <ul className="divide-y divide-line border-t border-line lg:hidden">
              {messages.map((m) => {
                const x = numbers.get(m.id)!;
                const waiting = m.status === "SCHEDULED" || m.status === "CANCELLED";
                return (
                  <li key={m.id} className="px-4 py-3">
                    <p className="text-lg font-extrabold text-ink">
                      {m.title} <Badge status={m.status} test={m.audience === "TEST"} />
                    </p>
                    <p className="text-base text-muted">
                      {m.toLabel} · <When m={m} today={today} tomorrow={tomorrow} />
                    </p>
                    {!waiting && (
                      <p className="mt-1 text-base text-ink">
                        Phones: {x.phones} sent · {pct(x.shown, x.phones)}% shown · {x.tapped} tapped
                        <br />
                        In Bredda: {x.inBredda} {x.inBredda === 1 ? "farmer" : "farmers"} · {x.read} read
                      </p>
                    )}
                    {m.status === "SCHEDULED" && (
                      <form action={cancelMessage} className="mt-1">
                        <input type="hidden" name="id" value={m.id} />
                        <button type="submit" className="text-base font-bold text-red-800 underline underline-offset-4">Cancel</button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function When({ m, today, tomorrow }: { m: { status: string; timing: string; sendDate: Date | null; sentAt: Date | null; cancelledAt: Date | null }; today: string; tomorrow: string }) {
  if (m.sentAt) return <>{`${dayWord(isoOf(m.sentAt), today, tomorrow)}, ${time(m.sentAt)}`}</>;
  const day = m.sendDate ? dayWord(isoOf(m.sendDate), today, tomorrow) : "";
  const slot = m.timing === "MORNING" ? "with the 7am reminders" : m.timing === "EVENING" ? "with the 6pm reminders" : "now";
  if (m.status === "SENDING") return <>Sending…</>;
  return <>{`${day}, ${slot}`}</>;
}

function Badge({ status, test }: { status: string; test: boolean }) {
  if (status === "SCHEDULED") return <span className="ml-1 rounded-full bg-accent-100 px-2.5 py-0.5 align-middle text-sm font-bold text-accent-900">Scheduled</span>;
  if (status === "CANCELLED") return <span className="ml-1 rounded-full bg-cream px-2.5 py-0.5 align-middle text-sm font-bold text-muted ring-1 ring-line">Cancelled</span>;
  if (test) return <span className="ml-1 rounded-full bg-cream px-2.5 py-0.5 align-middle text-sm font-bold text-muted ring-1 ring-line">Test to you</span>;
  return null;
}

const Dash = () => <span className="text-muted">–</span>;

/** "133 sent" over "88% shown (117)" with a thin bar: the count first, then the share. */
function Rate({ part, whole, unit }: { part: number; whole: number; unit: "phone" | "farmer" }) {
  const p = pct(part, whole);
  const second = unit === "phone" ? "shown" : "read";
  return (
    <div className="pr-4">
      <p className="text-base text-ink">
        <b className="tabular-nums">{whole}</b> {unit === "phone" ? "sent" : whole === 1 ? "farmer" : "farmers"}
      </p>
      <p className="text-base text-muted">
        {whole ? `${p}% ${second} (${part})` : `none ${second}`}
      </p>
      <div className="mt-1 h-1.5 rounded-full bg-line" aria-hidden>
        <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}
