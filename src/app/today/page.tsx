import Link from "next/link";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { ReminderItem } from "@/components/ReminderItem";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { TYPE_LABELS, animalLabel, toIsoDate, todayInNigeria } from "@/lib/animals";
import { formatDate } from "@/lib/breeding";
import { REMINDER_LABELS, birthDateFor, reminderWhen } from "@/lib/reminders";

export const metadata = { title: "Today · Bredda" };

export default function TodayPage() {
  return (
    <main>
      <AppNav current="/today" />
      <Suspense fallback={<p className="text-center text-lg text-stone-600">Loading today’s jobs…</p>}>
        <TodayList />
      </Suspense>
    </main>
  );
}

async function TodayList() {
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
      <h1 className="text-3xl font-bold">Today</h1>
      <p className="mb-6 text-lg text-stone-700">
        {dayName} ·{" "}
        {openCount === 0 ? "Nothing left to do" : `${openCount} ${openCount === 1 ? "job" : "jobs"} to do`}
      </p>

      {groups.size === 0 ? (
        <div className="space-y-4 rounded-xl bg-white p-6 text-center">
          <p className="text-xl font-semibold">Nothing to do today 👍</p>
          <p className="text-lg text-stone-700">
            Reminders appear here when you record heat or service on your animals.
          </p>
          <Link href="/animals" className="inline-block text-lg font-semibold text-green-800 underline">
            Go to my animals
          </Link>
        </div>
      ) : (
        <ul className="space-y-4">
          {[...groups.values()].map(({ animal, items }) => (
            <li key={animal.id} className="rounded-xl border-2 border-stone-200 bg-white">
              <Link
                href={`/animals/${animal.id}`}
                className="flex min-h-14 items-center justify-between gap-2 border-b-2 border-stone-100 px-4 py-3 active:bg-stone-100"
              >
                <span className="text-xl font-bold">
                  <span aria-hidden>{TYPE_LABELS[animal.type].emoji}</span> {animalLabel(animal)}
                </span>
                <span aria-hidden className="text-2xl text-stone-500">
                  ›
                </span>
              </Link>
              <ul className="divide-y-2 divide-stone-100 px-4">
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
                      detail={r.type === "BIRTH_DUE" ? `Birth expected ${formatDate(birthDateFor(due))}` : undefined}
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
