import { Suspense } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppNav";
import { BellIcon } from "@/components/Icons";
import { EmptyState } from "@/components/EmptyState";
import { MessagesBell } from "@/components/MessagesBell";
import { SettingsSkeleton } from "@/components/PageLoading";
import { card, textLink } from "@/components/styles";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { requireUser } from "@/lib/session";
import { MESSAGE_PAGES } from "@/lib/farmer-messages";
import { todayInNigeria } from "@/lib/animals";
import { addDays } from "@/lib/breeding";

export const metadata = { title: "Messages · Bredda" };

// Behind the bell: messages from Bredda (also for farmers without phone notifications) and the
// phone reminders this farmer got lately. Opening this page counts as reading the messages.

/** Phone reminders shown here: the last two weeks (records are kept 60 days). */
const REMINDER_DAYS = 14;
const SLOT_LABELS: Record<string, string> = {
  MORNING: "7am reminder",
  EVENING: "6pm reminder",
  BIRTH_MORNING: "Birth alarm, 7am",
  BIRTH_MIDDAY: "Birth alarm, 1pm",
  BIRTH_EVENING: "Birth alarm, 6pm",
};
const when = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" }).format(d);
const dayOf = (d: Date) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(d);

export default function MessagesPage() {
  return (
    <AppShell current={null} bell={<MessagesBell active />}>
      <main>
        <h1 className="mb-5 text-3xl font-extrabold tracking-tight">Messages</h1>
        <Suspense fallback={<SettingsSkeleton />}>
          <MessagesList />
        </Suspense>
      </main>
    </AppShell>
  );
}

async function MessagesListImpl() {
  const user = await requireUser();
  const since = new Date(`${addDays(todayInNigeria(), -(REMINDER_DAYS - 1))}T00:00:00Z`);
  const [messages, reminders] = await Promise.all([
    prisma.farmerMessage.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, readAt: true, createdAt: true, message: { select: { title: true, body: true, url: true } } },
    }),
    prisma.pushSend.findMany({
      where: { userId: user.id, date: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: { id: true, date: true, slot: true, body: true, url: true },
    }),
  ]);
  // Seen now: read. The ones that were new keep their "New" mark on this visit.
  const unread = messages.filter((m) => !m.readAt).map((m) => m.id);
  if (unread.length) await prisma.farmerMessage.updateMany({ where: { id: { in: unread }, readAt: null }, data: { readAt: new Date() } });

  return (
    <div className="space-y-8">
      <section aria-labelledby="from-bredda-h">
        <h2 id="from-bredda-h" className="mb-3 text-xl font-extrabold tracking-tight">From Bredda</h2>
        {messages.length === 0 ? (
          <EmptyState compact icon={<BellIcon className="h-7 w-7" />} title="No messages yet">
            When Bredda has news for farmers, it shows here.
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {messages.map((m) => {
              const fresh = unread.includes(m.id);
              const page = MESSAGE_PAGES.find((p) => p.url === m.message.url);
              return (
                <li key={m.id} className={`${card} p-4 ${fresh ? "border-l-4 border-accent-400" : ""}`}>
                  <p className="text-sm font-bold uppercase tracking-wide text-muted">
                    {when(m.createdAt)}
                    {fresh && <span className="ml-2 rounded-full bg-accent-400 px-2 py-0.5 text-xs text-action">New</span>}
                  </p>
                  <h3 className="mt-1 text-xl font-extrabold text-ink">{m.message.title}</h3>
                  <p className="mt-1 text-lg text-ink">{m.message.body}</p>
                  {page && page.url !== "/messages" && (
                    <Link href={page.url} className={`mt-2 inline-block text-lg ${textLink}`}>
                      Open {page.label}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="reminders-h">
        <h2 id="reminders-h" className="mb-1 text-xl font-extrabold tracking-tight">Your phone reminders</h2>
        <p className="mb-3 text-base text-muted">The last {REMINDER_DAYS} days.</p>
        {reminders.length === 0 ? (
          <p className="text-lg text-muted">None yet. Turn on phone reminders in Settings to get them.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {reminders.map((r) => (
              <li key={r.id} className="py-3">
                <p className="text-base font-bold text-muted">
                  {dayOf(r.date)} · {SLOT_LABELS[r.slot] ?? r.slot}
                </p>
                <Link href={r.url} className="text-lg font-semibold text-ink active:opacity-70">
                  {r.body}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function MessagesList() {
  return measure("page /messages", MessagesListImpl, { page: true });
}
