import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/AppNav";
import { PushPrompt } from "@/components/push/PushPrompt";
import { DeleteEventButton } from "@/components/DeleteEventButton";
import { DoneButton } from "@/components/DoneButton";
import { AnimalLoading, BackToAnimals } from "@/components/PageLoading";
import { ChevronRight, ClockIcon, PencilIcon } from "@/components/Icons";
import { EventLogger } from "@/components/EventLogger";
import { IconOrSpinner, LinkSpinner } from "@/components/LinkPending";
import { ReminderItem } from "@/components/ReminderItem";
import { CrossQuestion } from "@/components/animal/CrossQuestion";
import { SavedNote } from "@/components/animal/SavedNote";
import { Timeline } from "@/components/animal/Timeline";
import { BirthCalendarButton } from "@/components/animal/BirthCalendarButton";
import { OldCalendarDates } from "@/components/animal/OldCalendarDates";
import { alreadyAdded, calendarDates, oldCalendarDates } from "@/lib/birth-calendar";
import { EarTag } from "@/components/landing/EarTag";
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
  GESTATION_DAYS,
  STATUS_LABELS,
  addDays,
  computeStatus,
  daysBetween,
  formatDate,
  relativeDays,
  sortNewestFirst,
  type BreedingStatus,
} from "@/lib/breeding";
import {
  RED_AFTER_DAYS_LATE,
  askAgainText,
  asksAboutBirth,
  isWaiting,
  birthDateFor,
  isBirthOverdue,
  jobDate,
  lateness,
  reminderLabel,
  reminderWhen,
  serviceDateFor,
} from "@/lib/reminders";

export const metadata = { title: "Animal · Bredda" };

/** "Saved … Undo" shows only this long after the event was saved. */
const UNDO_MINUTES = 30;

function savedRecently(createdAt: Date): boolean {
  return Date.now() - createdAt.getTime() < UNDO_MINUTES * 60_000;
}

export default function AnimalPage({ params, searchParams }: PageProps<"/animals/[id]">) {
  return (
    <AppShell current="/animals" header={false}>
      <main>
        <Suspense fallback={<AnimalLoading />}>
          <AnimalDetails params={params} searchParams={searchParams} />
        </Suspense>
        {/* Offers phone reminders after a crossing is saved here, never when the page opens. */}
        <PushPrompt />
      </main>
    </AppShell>
  );
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The small coloured label on the dark card for where she is now. */
const PILL: Record<Exclude<BreedingStatus, "OPEN">, string> = {
  SERVED: "bg-sky-200 text-sky-950",
  PREGNANT: "bg-emerald-200 text-emerald-950",
  DUE_SOON: "bg-accent-400 text-action",
};
/** The main card is dark brown, and red only when something is late. */
const cardColour = (late: boolean) => (late ? "bg-red-800 text-white" : "bg-action text-paper");

/** "15 APR", as printed on the landing page's tag. */
function tagDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(`${iso}T00:00:00Z`))
    .toUpperCase();
}

/** "In 21 days · 13 Jan", "Tomorrow · 24 Dec", "Due today", "2 days late". */
function whenText(today: string, at: string): string {
  const d = daysBetween(today, at);
  if (d <= 0) return lateness(today, at).text;
  return `${d === 1 ? "Tomorrow" : `In ${d} days`} · ${formatDate(at).replace(/ \d{4}$/, "")}`;
}

/** "102 days to birth", "Birth is today", "Birth was 3 days ago". */
function daysToBirth(today: string, birth: string): string {
  const d = daysBetween(today, birth);
  if (d === 0) return "Birth is today";
  if (d === 1) return "1 day to birth";
  if (d > 0) return `${d} days to birth`;
  return `Birth was ${-d === 1 ? "yesterday" : `${-d} days ago`}`;
}

async function AnimalDetailsImpl({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const [{ id }, query, user] = await Promise.all([params, searchParams, requireUser()]);
  // The animal (with its events and reminders, in one joined query) and the farmer's males
  // for the "Crossed" picker don't depend on each other, so load them together.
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
          select: {
            id: true,
            type: true,
            dueDate: true,
            status: true,
            resultEventId: true,
            snoozedUntil: true,
            // A heat check after a crossing asks "Is she on heat again?".
            sourceEvent: { select: { type: true } },
          },
        },
        // Birth dates put in the phone calendar, to say when they no longer match.
        birthCalendars: { select: { id: true, readyDate: true, birthDate: true, clearedAt: true } },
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
  // Her birth dates now (for the phone calendar), and any old ones still in it.
  const birthDates = status?.dueDate ? calendarDates(status.dueDate, animal.type) : null;
  const oldDates = oldCalendarDates(animal.birthCalendars, birthDates, today).map((d) => ({ ...d, name: label }));

  // Her jobs, soonest first; "Has she given birth?" counts from her expected birth date.
  const jobs = animal.reminders
    .filter(
      (r) =>
        r.status === "PENDING" ||
        (status !== null &&
          asksAboutBirth(
            { type: r.type, status: r.status, dueDate: toIsoDate(r.dueDate), resultEventId: r.resultEventId },
            status,
            animal.type,
            today,
          )),
    )
    .map((r) => {
      const due = toIsoDate(r.dueDate);
      const waitUntil = r.snoozedUntil && toIsoDate(r.snoozedUntil);
      return {
        ...r,
        due,
        at: jobDate(r.type, due, animal.type, today, waitUntil),
        // A pregnancy check answered "Not sure": asked again on `waitUntil`.
        waitUntil: r.type === "PREGNANCY_CHECK" && waitUntil && isWaiting(waitUntil, today) ? waitUntil : null,
        afterCrossing: r.sourceEvent?.type === "SERVED",
      };
    })
    .sort((a, b) => a.at.localeCompare(b.at));
  type Job = (typeof jobs)[number];

  const males = isFemale
    ? allMales.filter((m) => m.type === animal.type).map((m) => ({ id: m.id, label: animalLabel(m) }))
    : [];

  // Just saved on this page: "Saved: Crossed today. Undo", while it is still her latest event.
  const savedId = typeof query.saved === "string" ? query.saved : null;
  const saved =
    savedId && events[0]?.id === savedId && savedRecently(events[0].createdAt)
      ? events[0]
      : null;

  // Her expected birth has passed: the one question is "Has she given birth?".
  const birthJob = status ? jobs.find((j) => isBirthOverdue(j.type, j.due, animal.type, today)) : undefined;
  const nextJob = jobs.find((j) => j !== birthJob);
  const mainJob = status && status.status !== "OPEN" ? (birthJob ?? nextJob) : birthJob;
  const otherJobs = jobs.filter((j) => j !== mainJob);
  // A job past its day turns the card red.
  const nextLate = nextJob !== undefined && !nextJob.waitUntil && lateness(today, nextJob.at).days > 0;

  const due = !status
    ? "MALE"
    : status.dueDate
      ? tagDate(status.dueDate)
      : status.status === "OPEN"
        ? "NOT CROSSED YET"
        : STATUS_LABELS[status.status].toUpperCase();
  const spoken = !status
    ? `${label}, male`
    : status.dueDate
      ? `${label}, due ${formatDate(status.dueDate)}`
      : `${label}, ${status.status === "OPEN" ? "not crossed yet" : STATUS_LABELS[status.status].toLowerCase()}`;

  const jobItem = (j: Job) => (
    <ReminderItem
      key={j.id}
      id={j.id}
      type={j.type}
      label={reminderLabel(j.type, j.due, animal.type, today)}
      birthOverdue={isBirthOverdue(j.type, j.due, animal.type, today)}
      birthMin={serviceDateFor(j.due, animal.type)}
      today={today}
      when={j.waitUntil ? askAgainText(j.waitUntil) : reminderWhen(today, j.at).text}
      late={!j.waitUntil && lateness(today, j.at).days > RED_AFTER_DAYS_LATE}
      detail={j.type === "BIRTH_DUE" ? `Birth expected ${formatDate(birthDateFor(j.due, animal.type))}` : undefined}
      done={false}
      canComplete={!j.waitUntil && j.due <= today}
      afterCrossing={j.afterCrossing}
    />
  );

  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-start justify-between">
          <BackToAnimals className="mb-0">
            <LinkSpinner />
          </BackToAnimals>
          <Link
            href={`/animals/${animal.id}/edit`}
            // Its text lines up with the right edge of the card below.
            className="-mr-3 inline-flex h-12 items-center gap-1.5 rounded-xl px-3 text-lg font-bold text-brand-800 active:bg-brand-50"
          >
            <IconOrSpinner>
              <PencilIcon className="h-5 w-5" />
            </IconOrSpinner>
            Edit
          </Link>
        </div>
        <div className="flex items-center gap-5">
          <EarTag
            id={`tag-${animal.id}`}
            name={(animal.name ?? "").toUpperCase()}
            number={(animal.tagNumber ?? "").toUpperCase()}
            due={due}
            dueLabel={status?.dueDate ? "DUE" : null}
            label={`${isFemale ? "Her" : "His"} ear tag: ${spoken}`}
            className="w-28 shrink-0 pl-1"
          />
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-[1.75rem] font-extrabold leading-tight tracking-tight">{label}</h1>
            <p className="mt-1 text-lg font-bold text-muted">
              {TYPE_LABELS[animal.type].one}
              {animal.tagNumber && <> · Tag {animal.tagNumber}</>}
            </p>
            {!isFemale && (
              <p className="mt-1 text-lg font-medium text-ink">You can pick him when you cross a female</p>
            )}
          </div>
        </div>

        <div className="mt-3 space-y-3">
          <OldCalendarDates items={oldDates} />
          {saved && (
            <SavedNote
              eventId={saved.id}
              text={`${EVENT_LABELS[saved.type]} ${relativeDays(today, toIsoDate(saved.date))
                .replace(/^(\d+) days ago$/, `on ${formatDate(toIsoDate(saved.date))}`)}`}
            />
          )}

          {status && birthJob && <BirthQuestion job={birthJob} birth={status.dueDate!} animalType={animal.type} today={today} />}

          {status && !birthJob && status.status === "OPEN" && (
            <CrossQuestion
              animalId={animal.id}
              males={males}
              today={today}
              heatToday={events[0]?.type === "IN_HEAT" && toIsoDate(events[0].date) === today}
            />
          )}

          {status && !birthJob && status.status !== "OPEN" && (
            <section aria-label="Her next job" className={`rounded-3xl p-4 ${cardColour(nextLate)}`}>
              <p className="flex items-center gap-2 text-base font-extrabold uppercase tracking-wide">
                <span className={`rounded-full px-2.5 py-0.5 text-sm normal-case tracking-normal ${PILL[status.status]}`}>
                  {STATUS_LABELS[status.status]}
                </span>
                <span className="opacity-90">Next job</span>
              </p>
              {nextJob ? (
                <>
                  <h2 className="mt-1 text-[1.65rem] font-extrabold leading-tight tracking-tight">
                    {reminderLabel(nextJob.type, nextJob.due, animal.type, today)}
                  </h2>
                  {nextJob.waitUntil ? (
                    // Answered "Not sure": asked again in 7 days; Undo asks now.
                    <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-3">
                      <p className="flex items-center gap-1.5 text-lg font-bold">
                        <ClockIcon className="h-5 w-5 shrink-0" />
                        {askAgainText(nextJob.waitUntil)}
                      </p>
                      <DoneButton id={nextJob.id} type={nextJob.type} done variant="hero" />
                    </div>
                  ) : (
                    <p className="mt-0.5 flex items-center gap-1.5 text-lg font-bold">
                      <ClockIcon className="h-5 w-5 shrink-0" />
                      {whenText(today, nextJob.at)}
                    </p>
                  )}
                  {!nextJob.waitUntil && nextJob.due <= today && (
                    <div className="mt-3">
                      <DoneButton
                        id={nextJob.id}
                        type={nextJob.type}
                        done={false}
                        today={today}
                        birthMin={serviceDateFor(nextJob.due, animal.type)}
                        afterCrossing={nextJob.afterCrossing}
                        variant="hero"
                      />
                    </div>
                  )}
                </>
              ) : (
                <h2 className="mt-1 text-[1.65rem] font-extrabold leading-tight tracking-tight">Nothing to do now</h2>
              )}

              {status.dueDate && (
                <div className="mt-4 border-t-2 border-white/25 pt-3">
                  <p className="text-2xl font-extrabold">{daysToBirth(today, status.dueDate)}</p>
                  <Timeline
                    crossed={addDays(status.dueDate, -GESTATION_DAYS[animal.type])}
                    birth={status.dueDate}
                    today={today}
                  />
                </div>
              )}
            </section>
          )}

          {/* Her birth is ahead: put the dates in the phone calendar. */}
          {status && !birthJob && birthDates && birthDates.birth > today && (
            <BirthCalendarButton
              animalId={animal.id}
              ready={birthDates.ready}
              birth={birthDates.birth}
              added={alreadyAdded(animal.birthCalendars, birthDates)}
            />
          )}
        </div>
      </div>

      {isFemale && status ? (
        <>
          {otherJobs.length > 0 && (
            <section>
              <h2 className="mb-1 text-2xl font-extrabold tracking-tight">
                {status.status === "OPEN" ? "Her jobs" : "Later jobs"}
              </h2>
              <ul className="divide-y-2 divide-line border-y-2 border-line">{otherJobs.map(jobItem)}</ul>
            </section>
          )}

          <details id="something-else" className="group rounded-2xl border-2 border-line bg-white">
            <summary className="flex h-14 cursor-pointer list-none items-center justify-between gap-2 px-4 text-lg font-extrabold [&::-webkit-details-marker]:hidden">
              <span className="whitespace-nowrap">Something else happened</span>
              <ChevronRight className="h-6 w-6 shrink-0 transition-transform group-open:rotate-90" />
            </summary>
            <div className="px-4 pb-4">
              <EventLogger
                animalId={animal.id}
                animalLabel={label}
                // Crossing is the question at the top while she is not crossed.
                types={status.status === "OPEN" && !birthJob ? EVENT_TYPES.filter((t) => t !== "SERVED") : EVENT_TYPES}
                males={males}
                today={today}
              />
            </div>
          </details>
        </>
      ) : null}

      <section>
        <h2 className="mb-2 text-2xl font-extrabold tracking-tight">About {isFemale ? "her" : "him"}</h2>
        <dl className="divide-y-2 divide-line border-y-2 border-line text-lg">
          {[
            ["Kind", `${TYPE_LABELS[animal.type].one} · ${SEX_LABELS[animal.sex]}`],
            ...(animal.name ? [["Name", animal.name]] : []),
            ...(animal.tagNumber ? [["Tag", animal.tagNumber]] : []),
            ["Age", formatAge(animal.dateOfBirth, animal.dobIsEstimated)],
            ["Born", `${animal.dobIsEstimated ? "About " : ""}${formatDate(toIsoDate(animal.dateOfBirth))}`],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2.5">
              <dt className="font-medium text-muted">{k}</dt>
              <dd className="min-w-0 break-words text-right font-bold">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {isFemale && (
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
      )}
    </div>
  );
}

/** Her expected birth has passed: "Has she given birth?" Yes (and the day) or Not yet. */
function BirthQuestion({
  job,
  birth,
  animalType,
  today,
}: {
  job: { id: string; type: "HEAT_CHECK" | "PREGNANCY_CHECK" | "BIRTH_DUE"; due: string; snoozedUntil: Date | null };
  birth: string;
  animalType: Parameters<typeof serviceDateFor>[1];
  today: string;
}) {
  const snoozed = job.snoozedUntil !== null && toIsoDate(job.snoozedUntil) > today;
  return (
    <section aria-label="Has she given birth?" className="rounded-3xl bg-red-800 p-4 text-white">
      <p className="text-base font-extrabold uppercase tracking-wide opacity-90">
        Due {formatDate(birth).replace(/ \d{4}$/, "")} · {relativeDays(today, birth)}
      </p>
      {snoozed ? (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-2xl font-extrabold">Has she given birth?</h2>
            <p className="text-lg font-bold">{askAgainText(toIsoDate(job.snoozedUntil!), today)}</p>
          </div>
          <DoneButton id={job.id} type={job.type} done variant="hero" />
        </div>
      ) : (
        <div className="mt-1">
          <DoneButton
            id={job.id}
            type={job.type}
            done={false}
            birthOverdue
            today={today}
            birthMin={serviceDateFor(job.due, animalType)}
            variant="hero"
            askNow
          />
        </div>
      )}
    </section>
  );
}

function AnimalDetails(props: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  return measure("page /animals/[id]", () => AnimalDetailsImpl(props), { page: true });
}
