import Link from "next/link";
import { Suspense } from "react";
import { AnimalAvatar } from "@/components/AnimalIcon";
import { AppShell } from "@/components/AppNav";
import { EmptyState, ListSkeleton } from "@/components/EmptyState";
import { CheckIcon } from "@/components/Icons";
import { ChevronOrSpinner } from "@/components/LinkPending";
import { card, secondaryButton } from "@/components/styles";
import { ReminderItem } from "@/components/ReminderItem";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { requireUser } from "@/lib/session";
import { TYPE_LABELS, animalLabel, toIsoDate, todayInNigeria } from "@/lib/animals";
import { formatDate } from "@/lib/breeding";
import { REMINDER_LABELS, birthDateFor, reminderWhen } from "@/lib/reminders";

export const metadata = { title: "Today · Bredda" };

export default function TodayPage() {
  return (
    <AppShell current="/today">
      <main>
        <Suspense fallback={<TodaySkeleton />}>
          <TodayList />
        </Suspense>
      </main>
    </AppShell>
  );
}

async function TodayListImpl() {
  const user = await requireUser();
  const today = todayInNigeria();
  const dueBy = new Date(`${today}T00:00:00Z`);
  // Midnight in Nigeria (UTC+1), to also show what was ticked off today.
  const startOfToday = new Date(`${today}T00:00:00+01:00`);

  const reminders = await prisma.reminder.findMany({
    where: {
      animal: { userId: user.id },
      dueDate: { lte: dueBy },
      OR: [{ status: "PENDING" }, { status: "DONE", completedAt: { gte: startOfToday } }],
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      type: true,
      dueDate: true,
      status: true,
      animal: { select: { id: true, name: true, tagNumber: true, type: true } },
    },
  });

  // Group by animal, keeping the animal with the oldest job first.
  const groups = new Map<string, { animal: (typeof reminders)[number]["animal"]; items: typeof reminders }>();
  for (const r of reminders) {
    const g = groups.get(r.animal.id) ?? { animal: r.animal, items: [] };
    g.items.push(r);
    groups.set(r.animal.id, g);
  }
  const openCount = reminders.filter((r) => r.status === "PENDING").length;

  const dayName = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Africa/Lagos",
  }).format(new Date());

  return (
    <div>
      <p className="text-sm font-bold uppercase tracking-wide text-muted">{dayName}</p>
      <h1 className="text-3xl font-extrabold tracking-tight">Today</h1>
      <p
        className={`mb-5 mt-3 inline-flex items-center gap-2 rounded-full px-4 py-2 text-base font-bold ${
          openCount === 0 ? "bg-brand-50 text-brand-900" : "bg-accent-100 text-accent-900"
        }`}
      >
        <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${openCount === 0 ? "bg-brand-600" : "bg-accent-500"}`} />
        {openCount === 0 ? "Nothing left to do" : `${openCount} ${openCount === 1 ? "job" : "jobs"} to do`}
      </p>

      {groups.size === 0 ? (
        <EmptyState
          icon={<CheckIcon className="h-8 w-8" />}
          title="Nothing to do today 👍"
          action={
            <Link href="/animals" className={secondaryButton}>
              Go to my animals
            </Link>
          }
        >
          Reminders appear here when you record heat or service on your animals.
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {[...groups.values()].map(({ animal, items }) => (
            <li key={animal.id} className={`${card} overflow-hidden`}>
              <Link
                href={`/animals/${animal.id}`}
                className="flex min-h-16 items-center gap-3 border-b border-line px-4 py-3 active:bg-stone-50"
              >
                <AnimalAvatar type={animal.type} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xl font-extrabold">{animalLabel(animal)}</span>
                  <span className="block text-sm font-semibold text-muted">{TYPE_LABELS[animal.type].one}</span>
                </span>
                <ChevronOrSpinner />
              </Link>
              <ul className="divide-y divide-line px-4">
                {items.map((r) => {
                  const due = toIsoDate(r.dueDate);
                  const when = reminderWhen(today, due);
                  return (
                    <ReminderItem
                      key={r.id}
                      id={r.id}
                      label={REMINDER_LABELS[r.type]}
                      when={when.text}
                      late={when.late}
                      detail={r.type === "BIRTH_DUE" ? `Birth expected ${formatDate(birthDateFor(due, animal.type))}` : undefined}
                      done={r.status === "DONE"}
                      canComplete
                    />
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TodaySkeleton() {
  return (
    <div>
      <span aria-hidden className="block h-4 w-40 animate-pulse rounded-full bg-stone-200" />
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Today</h1>
      <span aria-hidden className="mb-5 mt-3 block h-10 w-36 animate-pulse rounded-full bg-stone-200" />
      <ListSkeleton label="Loading today’s jobs…" rows={2} />
    </div>
  );
}

function TodayList() {
  return measure("page /today", TodayListImpl, { page: true });
}
