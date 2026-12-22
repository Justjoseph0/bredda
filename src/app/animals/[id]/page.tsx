import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AnimalAvatar } from "@/components/AnimalIcon";
import { AppShell } from "@/components/AppNav";
import { PushPrompt } from "@/components/push/PushPrompt";
import { DeleteEventButton } from "@/components/DeleteEventButton";
import { ListSkeleton, NextStep } from "@/components/EmptyState";
import { ArrowLeft, CalendarIcon, PencilIcon } from "@/components/Icons";
import { EventLogger } from "@/components/EventLogger";
import { LinkSpinner } from "@/components/LinkPending";
import { ReminderItem } from "@/components/ReminderItem";
import { StatusPanel } from "@/components/StatusBadge";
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
import {
  RED_AFTER_DAYS_LATE,
  asksAboutBirth,
  birthDateFor,
  isBirthOverdue,
  jobDate,
  lateness,
  reminderLabel,
  reminderWhen,
  serviceDateFor,
} from "@/lib/reminders";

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
        {/* Offers phone reminders after a crossing is saved here. */}
        <PushPrompt />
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
          // Open jobs, plus a done "Get ready for birth", which asks "Has she given birth?"
          // again once her birth is overdue (filtered below).
          where: {
            OR: [{ status: "PENDING" }, { type: "BIRTH_DUE", status: "DONE", resultEventId: null }],
          },
          orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
          select: { id: true, type: true, dueDate: true, status: true, resultEventId: true },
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
  const jobs = animal.reminders.filter(
    (r) =>
      r.status === "PENDING" ||
      (status !== null &&
        asksAboutBirth(
          { type: r.type, status: r.status, dueDate: toIsoDate(r.dueDate), resultEventId: r.resultEventId },
          status,
          animal.type,
          today,
        )),
  );
  const males = isFemale
    ? allMales.filter((m) => m.type === animal.type).map((m) => ({ id: m.id, label: animalLabel(m) }))
    : [];

  return (
    <div className="space-y-9">
      <header className="flex items-start gap-4">
        <AnimalAvatar type={animal.type} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-4xl font-extrabold leading-tight tracking-tight">{label}</h1>
          <p className="mt-1 text-xl font-bold text-ink">
            {TYPE_LABELS[animal.type].one} · {SEX_LABELS[animal.sex]}
          </p>
          <p className="text-lg font-medium text-muted">
            {animal.tagNumber && <>Tag {animal.tagNumber} · </>}
            {formatAge(animal.dateOfBirth, animal.dobIsEstimated)} · Born {animal.dobIsEstimated ? "about " : ""}
            {formatDate(toIsoDate(animal.dateOfBirth))}
          </p>
          <Link
            href={`/animals/${animal.id}/edit`}
            className="mt-3 inline-flex h-12 items-center gap-2 rounded-xl border-2 border-brand-800 px-4 text-lg font-bold text-brand-800 active:bg-brand-50"
          >
            <PencilIcon className="h-5 w-5" />
            Edit details
            <LinkSpinner />
          </Link>
        </div>
      </header>

      {isFemale && status ? (
        <>
          <StatusPanel status={status.status} dueDate={status.dueDate} today={today} animalType={animal.type}>
            {status.status === "OPEN" && (
              <>
                <p className="mt-2 text-lg font-medium text-muted">
                  {events.length === 0
                    ? "Nothing recorded yet. When she is on heat or served, record it below and Bredda will remind you what to do next."
                    : "Not served. When she is on heat or served, record it below."}
                </p>
                <a
                  href="#what-happened"
                  className="mt-4 flex h-14 w-full items-center justify-center rounded-2xl bg-action px-5 text-lg font-extrabold text-paper active:bg-action-press"
                >
                  Record what happened
                </a>
              </>
            )}
          </StatusPanel>

          <section>
            <h2 className="mb-2 text-2xl font-extrabold tracking-tight">Her jobs</h2>
            {jobs.length === 0 ? (
              <p className="border-y-2 border-line py-4 text-lg font-medium text-muted">No jobs for her right now.</p>
            ) : (
              <ul className="divide-y-2 divide-line border-y-2 border-line">
                {jobs.map((r) => {
                  const due = toIsoDate(r.dueDate);
                  // Counted from her expected birth date for "Has she given birth?".
                  const at = jobDate(r.type, due, animal.type, today);
                  const when = reminderWhen(today, at);
                  return (
                    <ReminderItem
                      key={r.id}
                      id={r.id}
                      type={r.type}
                      label={reminderLabel(r.type, due, animal.type, today)}
                      birthOverdue={isBirthOverdue(r.type, due, animal.type, today)}
                      birthMin={serviceDateFor(due, animal.type)}
                      today={today}
                      when={when.text}
                      late={lateness(today, at).days > RED_AFTER_DAYS_LATE}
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

          <section id="what-happened" className="scroll-mt-6">
            <h2 className="mb-3 text-2xl font-extrabold tracking-tight">What happened?</h2>
            <EventLogger
              animalId={animal.id}
              animalLabel={label}
              types={EVENT_TYPES}
              males={males}
              today={today}
            />
          </section>

          <section>
            <h2 className="mb-2 text-2xl font-extrabold tracking-tight">History</h2>
            {events.length === 0 ? (
              <p className="border-y-2 border-line py-4 text-lg font-medium text-muted">Nothing recorded yet.</p>
            ) : (
              <ol className="divide-y-2 divide-line border-y-2 border-line">
                {events.map((e, i) => {
                  const iso = toIsoDate(e.date);
                  return (
                    <li key={e.id} className="flex flex-wrap items-start justify-between gap-x-3 py-4">
                      <div className="min-w-0 flex-1">
                        <p className="text-xl font-extrabold">{EVENT_LABELS[e.type]}</p>
                        <p className="text-lg font-medium text-muted">
                          {formatDate(iso)} · {relativeDays(today, iso)}
                          {i === 0 && <span className="font-extrabold text-ink"> · Latest</span>}
                        </p>
                        {e.sire && <p className="text-lg font-medium text-muted">Male: {animalLabel(e.sire)}</p>}
                      </div>
                      <DeleteEventButton eventId={e.id} />
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </>
      ) : (
        <NextStep
          tone="quiet"
          icon={<CalendarIcon className="h-6 w-6" />}
          title="Breeding records are on females"
          text="When you record “Served” on one of your females, you can pick this male."
          href="/animals"
          button="Go to my females"
        />
      )}
    </div>
  );
}

function AnimalDetails(props: { params: Promise<{ id: string }> }) {
  return measure("page /animals/[id]", () => AnimalDetailsImpl(props), { page: true });
}
