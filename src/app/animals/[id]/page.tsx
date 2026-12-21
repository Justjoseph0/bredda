import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AnimalAvatar } from "@/components/AnimalIcon";
import { AppShell } from "@/components/AppNav";
import { DeleteEventButton } from "@/components/DeleteEventButton";
import { EmptyState, ListSkeleton } from "@/components/EmptyState";
import { ArrowLeft, BellIcon, CalendarIcon, PencilIcon } from "@/components/Icons";
import { EventLogger } from "@/components/EventLogger";
import { LinkSpinner } from "@/components/LinkPending";
import { ReminderItem } from "@/components/ReminderItem";
import { DueStrip, StatusBadge } from "@/components/StatusBadge";
import { card, secondaryButton } from "@/components/styles";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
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
    <AppShell current="/animals">
      <main>
        <Link
          href="/animals"
          className="-ml-2 mb-3 inline-flex h-12 items-center gap-2 rounded-xl px-2 text-lg font-bold text-brand-800 active:bg-brand-50"
        >
          <ArrowLeft />
          My animals
          <LinkSpinner />
        </Link>
        <Suspense fallback={<ListSkeleton label="Loading…" rows={3} />}>
          <AnimalDetails params={params} />
        </Suspense>
      </main>
    </AppShell>
  );
}

async function AnimalDetailsImpl({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  // The animal (with its events and reminders, in one joined query) and the farmer's males
  // for the "Served" picker don't depend on each other, so load them together.
  const [animal, allMales] = await Promise.all([
    prisma.animal.findFirst({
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
    }),
    prisma.animal.findMany({
      where: { userId: user.id, sex: "MALE" },
      select: { id: true, name: true, tagNumber: true, type: true },
      orderBy: [{ name: "asc" }, { tagNumber: "asc" }],
    }),
  ]);
  if (!animal) notFound();

  const today = todayInNigeria();
  const label = animalLabel(animal);
  const isFemale = animal.sex === "FEMALE";
  const events = sortNewestFirst(animal.breedingEvents);
  const status = isFemale ? computeStatus(events, animal.type, today) : null;
  const males = isFemale
    ? allMales.filter((m) => m.type === animal.type).map((m) => ({ id: m.id, label: animalLabel(m) }))
    : [];

  return (
    <div className="space-y-9">
      <section className={`${card} space-y-4 p-5`}>
        <div className="flex items-start gap-4">
          <AnimalAvatar type={animal.type} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h1 className="min-w-0 text-3xl font-extrabold leading-tight tracking-tight">{label}</h1>
              {status && <StatusBadge status={status.status} dueDate={status.dueDate} today={today} />}
            </div>
            <p className="mt-1 text-lg font-medium text-muted">
              {TYPE_LABELS[animal.type].one} · {SEX_LABELS[animal.sex]}
            </p>
          </div>
        </div>
        {status?.dueDate && (
          <p>
            <DueStrip dueDate={status.dueDate} today={today} size="lg" />
          </p>
        )}
        <dl className="grid grid-cols-2 gap-2">
          <Fact term="Age" value={formatAge(animal.dateOfBirth, animal.dobIsEstimated)} />
          {animal.tagNumber && <Fact term="Tag" value={animal.tagNumber} />}
          <Fact
            term="Born"
            value={`${animal.dobIsEstimated ? "About " : ""}${formatDate(toIsoDate(animal.dateOfBirth))}`}
            wide={!!animal.tagNumber}
          />
        </dl>
        <Link href={`/animals/${animal.id}/edit`} className={secondaryButton}>
          <PencilIcon />
          Edit details
          <LinkSpinner className="-mr-7" />
        </Link>
      </section>

      {isFemale ? (
        <>
          <section>
            <h2 className="mb-3 text-xl font-extrabold tracking-tight">Coming up</h2>
            {animal.reminders.length === 0 ? (
              <EmptyState compact icon={<BellIcon className="h-6 w-6" />} title="No reminders.">
                Record heat or service below and Bredda will remind you what to do next.
              </EmptyState>
            ) : (
              <ul className={`${card} divide-y divide-line px-4`}>
                {animal.reminders.map((r) => {
                  const due = toIsoDate(r.dueDate);
                  const when = reminderWhen(today, due);
                  return (
                    <ReminderItem
                      key={r.id}
                      id={r.id}
                      type={r.type}
                      label={REMINDER_LABELS[r.type]}
                      when={when.text}
                      late={when.late}
                      detail={
                        r.type === "BIRTH_DUE" ? `Birth expected ${formatDate(birthDateFor(due, animal.type))}` : undefined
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
            <h2 className="mb-3 text-xl font-extrabold tracking-tight">What happened?</h2>
            <div className={`${card} p-4`}>
              <EventLogger
                animalId={animal.id}
                animalLabel={label}
                types={EVENT_TYPES}
                males={males}
                today={today}
              />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-xl font-extrabold tracking-tight">History</h2>
            {events.length === 0 ? (
              <EmptyState compact icon={<CalendarIcon className="h-6 w-6" />} title="Nothing recorded yet.">
                Tap what happened above to record her first event.
              </EmptyState>
            ) : (
              <ol className="relative space-y-3 before:absolute before:bottom-4 before:left-[1.1rem] before:top-4 before:w-0.5 before:bg-line">
                {events.map((e, i) => {
                  const iso = toIsoDate(e.date);
                  return (
                    <li key={e.id} className="relative flex gap-3">
                      <span
                        aria-hidden
                        className={`relative z-10 mt-5 ml-[0.6rem] h-4 w-4 shrink-0 rounded-full ring-4 ring-cream ${
                          i === 0 ? "bg-accent-400" : "bg-brand-600"
                        }`}
                      />
                      <div className={`${card} flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-2 p-4`}>
                        <div className="min-w-0 flex-1">
                          <p className="text-lg font-extrabold">{EVENT_LABELS[e.type]}</p>
                          <p className="text-base font-medium text-muted">
                            {formatDate(iso)} ({relativeDays(today, iso)})
                          </p>
                          {e.sire && (
                            <p className="text-base font-medium text-muted">Male: {animalLabel(e.sire)}</p>
                          )}
                        </div>
                        <DeleteEventButton eventId={e.id} />
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </>
      ) : (
        <EmptyState compact icon={<CalendarIcon className="h-6 w-6" />} title="Breeding records are on females">
          Breeding events are recorded on female animals. When you record “Served” for a female, you can pick
          this male.
        </EmptyState>
      )}
    </div>
  );
}

function Fact({ term, value, wide = false }: { term: string; value: string; wide?: boolean }) {
  return (
    <div className={`rounded-2xl bg-cream px-3 py-2.5 ${wide ? "col-span-2" : ""}`}>
      <dt className="text-sm font-bold uppercase tracking-wide text-muted">{term}</dt>
      <dd className="text-lg font-bold">{value}</dd>
    </div>
  );
}

function AnimalDetails(props: { params: Promise<{ id: string }> }) {
  return measure("page /animals/[id]", () => AnimalDetailsImpl(props), { page: true });
}
