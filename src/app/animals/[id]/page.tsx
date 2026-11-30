import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeleteEventButton } from "@/components/DeleteEventButton";
import { EventLogger } from "@/components/EventLogger";
import { ReminderItem } from "@/components/ReminderItem";
import { DueDate, StatusBadge } from "@/components/StatusBadge";
import { secondaryButton } from "@/components/styles";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import {
  SEX_LABELS,
  TYPE_LABELS,
  animalLabel,
  formatAge,
  toIsoDate,
  todayInNigeria,
} from "@/lib/animals";
import {
  EVENT_LABELS,
  EVENT_TYPES,
  computeStatus,
  formatDate,
  relativeDays,
  sortNewestFirst,
} from "@/lib/breeding";
import { REMINDER_LABELS, birthDateFor, reminderWhen } from "@/lib/reminders";

export const metadata = { title: "Animal · Bredda" };

export default function AnimalPage({ params }: PageProps<"/animals/[id]">) {
  return (
    <main>
      <Link href="/animals" className="mb-4 inline-flex h-12 items-center text-lg text-green-800 underline">
        ← My animals
      </Link>
      <Suspense fallback={<p className="text-center text-lg text-stone-600">Loading…</p>}>
        <AnimalDetails params={params} />
      </Suspense>
    </main>
  );
}

async function AnimalDetails({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const animal = await prisma.animal.findFirst({
    where: { id, userId: user.id },
    include: {
      breedingEvents: {
        select: {
          id: true,
          type: true,
          date: true,
          createdAt: true,
          sire: { select: { name: true, tagNumber: true } },
        },
      },
      reminders: {
        where: { status: "PENDING" },
        orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
        select: { id: true, type: true, dueDate: true },
      },
    },
  });
  if (!animal) notFound();

  const today = todayInNigeria();
  const label = animalLabel(animal);
  const isFemale = animal.sex === "FEMALE";
  const events = sortNewestFirst(animal.breedingEvents);
  const status = isFemale ? computeStatus(events, animal.type, today) : null;
  const males = isFemale
    ? (
        await prisma.animal.findMany({
          where: { userId: user.id, type: animal.type, sex: "MALE" },
          select: { id: true, name: true, tagNumber: true },
          orderBy: [{ name: "asc" }, { tagNumber: "asc" }],
        })
      ).map((m) => ({ id: m.id, label: animalLabel(m) }))
    : [];

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-3xl font-bold">{label}</h1>
          {status && <StatusBadge status={status.status} />}
        </div>
        {status?.dueDate && (
          <p className="rounded-xl bg-amber-50 p-4 text-xl font-semibold">
            <DueDate dueDate={status.dueDate} today={today} />
          </p>
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl bg-white p-4 text-lg">
          <dt className="text-stone-600">Kind</dt>
          <dd>
            <span aria-hidden>{TYPE_LABELS[animal.type].emoji}</span> {TYPE_LABELS[animal.type].one}
          </dd>
          <dt className="text-stone-600">Sex</dt>
          <dd>{SEX_LABELS[animal.sex]}</dd>
          {animal.tagNumber && (
            <>
              <dt className="text-stone-600">Tag</dt>
              <dd>{animal.tagNumber}</dd>
            </>
          )}
          <dt className="text-stone-600">Age</dt>
          <dd>{formatAge(animal.dateOfBirth, animal.dobIsEstimated)}</dd>
          <dt className="text-stone-600">Born</dt>
          <dd>
            {animal.dobIsEstimated ? "About " : ""}
            {formatDate(toIsoDate(animal.dateOfBirth))}
          </dd>
        </dl>
        <Link href={`/animals/${animal.id}/edit`} className={secondaryButton}>
          Edit details
        </Link>
      </section>

      {isFemale ? (
        <>
          <section>
            <h2 className="mb-3 text-2xl font-bold">Coming up</h2>
            {animal.reminders.length === 0 ? (
              <p className="rounded-xl bg-white p-4 text-lg text-stone-700">No reminders.</p>
            ) : (
              <ul className="divide-y-2 divide-stone-100 rounded-xl border-2 border-stone-200 bg-white px-4">
                {animal.reminders.map((r) => {
                  const due = toIsoDate(r.dueDate);
                  const when = reminderWhen(today, due);
                  return (
                    <ReminderItem
                      key={r.id}
                      id={r.id}
                      label={REMINDER_LABELS[r.type]}
                      when={when.text}
                      late={when.late}
                      detail={
                        r.type === "BIRTH_DUE" ? `Birth expected ${formatDate(birthDateFor(due))}` : undefined
                      }
                      done={false}
                      canComplete={due <= today}
                    />
                  );
                })}
              </ul>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-2xl font-bold">What happened?</h2>
            <EventLogger
              animalId={animal.id}
              animalLabel={label}
              types={EVENT_TYPES}
              males={males}
              today={today}
            />
          </section>

          <section>
            <h2 className="mb-3 text-2xl font-bold">History</h2>
            {events.length === 0 ? (
              <p className="rounded-xl bg-white p-4 text-lg text-stone-700">Nothing recorded yet.</p>
            ) : (
              <ul className="space-y-3">
                {events.map((e) => {
                  const iso = toIsoDate(e.date);
                  return (
                    <li
                      key={e.id}
                      className="flex flex-wrap items-start justify-between gap-x-2 rounded-xl border-2 border-stone-200 bg-white p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xl font-semibold">{EVENT_LABELS[e.type]}</p>
                        <p className="text-lg text-stone-700">
                          {formatDate(iso)} ({relativeDays(today, iso)})
                        </p>
                        {e.sire && <p className="text-lg text-stone-700">Male: {animalLabel(e.sire)}</p>}
                      </div>
                      <DeleteEventButton eventId={e.id} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      ) : (
        <p className="rounded-xl bg-white p-4 text-lg text-stone-700">
          Breeding events are recorded on female animals. When you record “Served” for a female, you can
          pick this male.
        </p>
      )}
    </div>
  );
}
