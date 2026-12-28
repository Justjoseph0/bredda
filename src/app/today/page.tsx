import { MessagesBell } from "@/components/MessagesBell";
import { MessageBanner } from "@/components/MessageBanner";
import Link from "next/link";
import { Suspense } from "react";
import { AnimalAvatar } from "@/components/AnimalIcon";
import { AppShell } from "@/components/AppNav";
import { TodaySkeleton } from "@/components/PageLoading";
import { DoneButton } from "@/components/DoneButton";
import { NextStep } from "@/components/EmptyState";
import { ShowMore } from "@/components/ShowMore";
import { AboutYouCard } from "@/components/AboutYouCard";
import { OldCalendarDates } from "@/components/animal/OldCalendarDates";
import { calendarDates, oldCalendarDates } from "@/lib/birth-calendar";
import { InstallPrompt } from "@/components/install/InstallPrompt";
import { PushPrompt } from "@/components/push/PushPrompt";
import { TimeZoneNote } from "@/components/TimeZoneNote";
import { CheckIcon, ClockIcon, PlusIcon } from "@/components/Icons";
import { ChevronOrSpinner } from "@/components/LinkPending";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { jobState } from "@/lib/push-messages";
import { requireUser } from "@/lib/session";
import { TYPE_LABELS, animalLabel, toIsoDate, todayInNigeria, type AnimalTypeValue } from "@/lib/animals";
import { EVENT_LABELS, addDays, computeStatus, daysBetween, formatDate, sortNewestFirst, type EventTypeValue } from "@/lib/breeding";
import {
  RED_AFTER_DAYS_LATE,
  REMINDER_LABELS,
  jobDate,
  lateness,
  birthDateFor,
  isBirthOverdue,
  reminderLabel,
  serviceDateFor,
  type ReminderTypeValue,
  answeredToday,
  askAgainText,
} from "@/lib/reminders";

export const metadata = { title: "Today · Bredda" };

/** "Coming up" shows pending reminders due within this many days after today. */
const UPCOMING_DAYS = 7;

type AnimalRef = { id: string; name: string | null; tagNumber: string | null; type: AnimalTypeValue };

export default function TodayPage({ searchParams }: PageProps<"/today">) {
  return (
    <AppShell current="/today" bell={<MessagesBell />}>
      <main>
        <Suspense fallback={null}>
          <WelcomeNote searchParams={searchParams} />
        </Suspense>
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

  const upcomingSelect = {
    id: true,
    type: true,
    dueDate: true,
    animal: { select: { id: true, name: true, tagNumber: true, type: true } },
  } as const;
  const afterToday = { animal: { userId: user.id }, status: "PENDING" as const, dueDate: { gt: dueBy } };

  // Today's jobs, the next 7 days, the very next reminder (shown only when the next
  // 7 days are empty) and the animal count (for the empty screen) don't depend on
  // each other, so load them together.
  const [reminders, nextWeek, nextOne, animalCount, about, calendars, news] = await Promise.all([
    prisma.reminder.findMany({
      where: {
        animal: { userId: user.id },
        dueDate: { lte: dueBy },
        OR: [
          { status: "PENDING" },
          { status: "DONE", completedAt: { gte: startOfToday } },
          // "Get ready for birth" already done: asks "Has she given birth?" once overdue.
          { type: "BIRTH_DUE", status: "DONE", resultEventId: null },
        ],
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        type: true,
        dueDate: true,
        status: true,
        completedAt: true,
        snoozedUntil: true,
        resultEventId: true,
        resultEvent: { select: { type: true } },
        // A heat check after a crossing asks "Is she on heat again?".
        sourceEvent: { select: { type: true } },
        animal: {
          select: {
            id: true,
            name: true,
            tagNumber: true,
            type: true,
            // Her latest events, to tell whether her cycle is still open (computeStatus).
            breedingEvents: {
              select: { type: true, date: true, createdAt: true },
              orderBy: [{ date: "desc" }, { createdAt: "desc" }],
              take: 20,
            },
          },
        },
      },
    }),
    prisma.reminder.findMany({
      where: { ...afterToday, dueDate: { gt: dueBy, lte: new Date(`${addDays(today, UPCOMING_DAYS)}T00:00:00Z`) } },
      orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
      select: upcomingSelect,
    }),
    prisma.reminder.findFirst({
      where: afterToday,
      orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
      select: upcomingSelect,
    }),
    prisma.animal.count({ where: { userId: user.id } }),
    // "About you" shows from the day after the first animal, until Save or Skip.
    prisma.user.findUnique({
      where: { id: user.id },
      select: { profileAskedAt: true, animals: { orderBy: { createdAt: "asc" }, take: 1, select: { createdAt: true } } },
    }),
    // Birth dates in the phone calendar that are still ahead: told to delete them if they changed.
    prisma.animal.findMany({
      where: { userId: user.id, birthCalendars: { some: { clearedAt: null, birthDate: { gte: dueBy } } } },
      select: {
        name: true,
        tagNumber: true,
        type: true,
        breedingEvents: { select: { type: true, date: true, createdAt: true } },
        birthCalendars: { where: { clearedAt: null }, select: { id: true, readyDate: true, birthDate: true, clearedAt: true } },
      },
    }),
    // The newest message from Bredda not opened or closed yet.
    prisma.farmerMessage.findFirst({
      where: { userId: user.id, readAt: null, dismissedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, message: { select: { title: true, body: true } } },
    }),
  ]);
  const oldDates = calendars.flatMap((a) => {
    const due = computeStatus(sortNewestFirst(a.breedingEvents), a.type, today).dueDate;
    return oldCalendarDates(a.birthCalendars, due ? calendarDates(due, a.type) : null, today).map((d) => ({ ...d, name: animalLabel(a) }));
  });
  const upcoming = nextWeek.length > 0 ? nextWeek : nextOne ? [nextOne] : [];

  // A birth reminder asks "Has she given birth?" once her birth is overdue and her cycle
  // is still open, even if "Get ready for birth" was already marked done. "Not yet" on a
  // birth hides that job until tomorrow; it is listed with today's answers. The phone
  // reminders use the same rule (src/lib/push-messages.ts).
  const state = new Map(reminders.map((r) => [r.id, jobState(r, today)]));
  const isOpen = (r: (typeof reminders)[number]) => state.get(r.id) !== "closed";
  const isSnoozed = (r: (typeof reminders)[number]) => state.get(r.id) === "snoozed";
  // Most overdue first (by the job's date: her expected birth date for "Has she given
  // birth?"), so the most urgent job is the one at the top.
  const open = reminders
    .filter((r) => isOpen(r) && !isSnoozed(r))
    .map((r, i) => ({ r, i, at: jobDateOf(r, today) }))
    .sort((a, b) => a.at.localeCompare(b.at) || a.i - b.i)
    .map(({ r }) => r);
  // "Not yet" / "Not sure" answered today is listed with Undo; on the days after, it is hidden
  // until it is asked again.
  const answered = [
    ...reminders.filter((r) => isSnoozed(r) && answeredToday(r.type, r.snoozedUntil && toIsoDate(r.snoozedUntil), today)),
    ...reminders.filter((r) => r.status === "DONE" && !isOpen(r) && r.completedAt !== null && r.completedAt >= startOfToday),
  ];
  const [first, ...rest] = open;
  const lateCount = open.filter((r) => jobDateOf(r, today) < today).length;
  // A late job or a birth to answer comes before a message from Bredda.
  const urgentFirst = !!first && (jobDateOf(first, today) < today || birthOverdue(first, today));

  const firstAnimal = about?.animals[0]?.createdAt;
  const askAbout = !!about && !about.profileAskedAt && !!firstAnimal && toIsoDate(new Date(firstAnimal.getTime() + 3600_000)) < today;

  const dayName = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Africa/Lagos",
  }).format(new Date());

  return (
    <div>
      {/* Once there is an animal, offer to put Bredda on the phone. */}
      {animalCount > 0 && <InstallPrompt />}
      {/* Offers phone reminders once a job is waiting or coming up (never with the install guide). */}
      {animalCount > 0 && <PushPrompt hasJobs={open.length > 0 || upcoming.length > 0} />}
      {news && !urgentFirst && <MessageBanner id={news.id} title={news.message.title} body={news.message.body} />}
      <p className="text-base font-bold uppercase tracking-wide text-muted">{dayName}</p>
      <h1 className="mb-5 text-4xl font-extrabold tracking-tight">
        {open.length === 0
          ? "Today"
          : `${open.length} ${open.length === 1 ? "job" : "jobs"}${lateCount > 0 ? `, ${lateCount} late` : " today"}`}
      </h1>

      {first ? (
        <>
          <FirstJob reminder={first} today={today} />
          {news && urgentFirst && (
            <div className="mt-5">
              <MessageBanner id={news.id} title={news.message.title} body={news.message.body} />
            </div>
          )}
        </>
      ) : animalCount === 0 ? (
        <NextStep
          icon={<PlusIcon className="h-7 w-7" />}
          title="Add your first animal"
          text="Bredda tells you when to check for heat, check if she is pregnant, and get ready for birth."
          href="/animals/new"
          button={
            <>
              <PlusIcon className="h-6 w-6" />
              Add an animal
            </>
          }
        />
      ) : (
        <NextStep
          icon={<CheckIcon className="h-7 w-7" />}
          title={answered.length > 0 ? "All done for today" : "Nothing to do today"}
          text={
            upcoming.length > 0
              ? "Your next job is below."
              : "When you cross a female, add the day on her page. Bredda will remind you what to do next."
          }
          href="/animals"
          button={upcoming.length > 0 ? "See my animals" : "Add a crossing"}
        />
      )}

      {oldDates.length > 0 && (
        <div className="mt-6">
          <OldCalendarDates items={oldDates} showName />
        </div>
      )}

      {(rest.length > 0 || answered.length > 0) && (
        <section className="mt-9">
          <h2 className="mb-2 text-2xl font-extrabold tracking-tight">
            {first ? "Also today" : "Done today"}
          </h2>
          <ShowMore first={3} className="divide-y divide-line border-y border-line">
            {[...rest, ...answered].map((r) => (
              <TaskRow key={r.id} reminder={r} today={today} snoozed={isSnoozed(r)} open={isOpen(r)} />
            ))}
          </ShowMore>
        </section>
      )}

      {upcoming.length > 0 && (
        <section className="mt-9">
          <h2 className="mb-2 text-2xl font-extrabold tracking-tight">Coming up</h2>
          <ul className="divide-y-2 divide-line border-y-2 border-line">
            {upcoming.map((r) => {
              const due = toIsoDate(r.dueDate);
              const days = daysBetween(today, due);
              return (
                <li key={r.id}>
                  <Link
                    href={`/animals/${r.animal.id}`}
                    className="flex min-h-20 items-center gap-3 py-3 active:bg-black/5"
                  >
                    <AnimalAvatar type={r.animal.type} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-xl font-extrabold leading-snug">{animalLabel(r.animal)}</span>
                      <span className="block text-lg font-semibold text-ink">{REMINDER_LABELS[r.type]}</span>
                      <span className="block text-base font-medium text-muted">{formatDate(due)}</span>
                    </span>
                    <span className="shrink-0 text-right leading-none">
                      <span className="block text-3xl font-extrabold text-brand-800">{days}</span>
                      <span className="mt-1 block text-sm font-bold uppercase tracking-wide text-muted">
                        {days === 1 ? "day left" : "days left"}
                      </span>
                    </span>
                    <ChevronOrSpinner />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {askAbout && <AboutYouCard />}
    </div>
  );
}

type TodayReminder = {
  id: string;
  type: ReminderTypeValue;
  dueDate: Date;
  status: string;
  snoozedUntil: Date | null;
  /** The event the farmer's answer recorded, if any. */
  resultEvent: { type: EventTypeValue } | null;
  /** The event the job was worked out from ("SERVED": a heat check after a crossing). */
  sourceEvent: { type: EventTypeValue } | null;
  animal: AnimalRef;
};

/**
 * "3 days late", "1 day late" or "Due today", counted from the job's date: for
 * "Has she given birth?" that is her expected birth date.
 */
function howLate(r: Pick<TodayReminder, "type" | "dueDate" | "animal" | "snoozedUntil">, today: string) {
  const l = lateness(today, jobDateOf(r, today));
  return { ...l, late: l.days > 0 };
}

function jobDateOf(r: Pick<TodayReminder, "type" | "dueDate" | "animal" | "snoozedUntil">, today: string): string {
  return jobDate(r.type, toIsoDate(r.dueDate), r.animal.type, today, r.snoozedUntil && toIsoDate(r.snoozedUntil));
}

function labelOf(r: Pick<TodayReminder, "type" | "dueDate" | "animal">, today: string): string {
  return reminderLabel(r.type, toIsoDate(r.dueDate), r.animal.type, today);
}

function birthOverdue(r: Pick<TodayReminder, "type" | "dueDate" | "animal">, today: string): boolean {
  return isBirthOverdue(r.type, toIsoDate(r.dueDate), r.animal.type, today);
}

function birthLine(r: Pick<TodayReminder, "type" | "dueDate" | "animal">): string | null {
  return r.type === "BIRTH_DUE"
    ? `Birth expected ${formatDate(birthDateFor(toIsoDate(r.dueDate), r.animal.type))}`
    : null;
}

/** The most urgent job, big at the top: bright red when late, laterite when due today. */
function FirstJob({ reminder: r, today }: { reminder: TodayReminder; today: string }) {
  const when = howLate(r, today);
  const extra = birthLine(r);
  return (
    <section
      aria-label="Do this first"
      className={`rounded-3xl p-4 ${when.late ? "bg-red-800 text-white" : "bg-brand-800 text-paper"}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="whitespace-nowrap text-base font-extrabold uppercase tracking-wide">Do this first</p>
        <span
          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-base font-extrabold ${
            when.late ? "bg-white text-red-800" : "bg-accent-400 text-action"
          }`}
        >
          <ClockIcon className="h-4 w-4 shrink-0" />
          {when.text}
        </span>
      </div>
      <p className="mt-3 text-3xl font-extrabold leading-tight">{labelOf(r, today)}</p>
      <Link
        href={`/animals/${r.animal.id}`}
        className="flex min-h-12 items-center gap-2 text-2xl font-bold active:opacity-70"
      >
        <span className="truncate underline decoration-2 underline-offset-4">{animalLabel(r.animal)}</span>
        <span className="shrink-0 text-lg font-semibold">
          · {TYPE_LABELS[r.animal.type].one}
        </span>
      </Link>
      {extra && <p className="text-lg font-semibold">{extra}</p>}
      <div className="mt-4">
        <DoneButton
          id={r.id}
          type={r.type}
          done={false}
          birthOverdue={birthOverdue(r, today)}
          afterCrossing={r.sourceEvent?.type === "SERVED"}
          birthMin={serviceDateFor(toIsoDate(r.dueDate), r.animal.type)}
          today={today}
          variant="hero"
          // "Has she given birth?": Yes and Not yet right here, as on her page.
          askNow={birthOverdue(r, today)}
          hideQuestion
        />
      </div>
    </section>
  );
}

/**
 * One job in "Also today": animal, what to do, how late, and a small Done (or Undo once
 * answered). Kept quiet: grey text, red only when more than 3 days late.
 */
function TaskRow({
  reminder: r,
  today,
  snoozed,
  open,
}: {
  reminder: TodayReminder;
  today: string;
  snoozed: boolean;
  /** Still to do (a done "Get ready for birth" that now asks "Has she given birth?" counts). */
  open: boolean;
}) {
  const done = !open;
  const answered = done || snoozed;
  const when = howLate(r, today);
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <Link href={`/animals/${r.animal.id}`} className="min-w-0 flex-1 active:opacity-70">
        <span className={`block truncate text-xl font-extrabold ${answered ? "text-muted" : "text-ink"}`}>
          {animalLabel(r.animal)}
        </span>
        <span className={`block text-lg font-medium ${done ? "text-muted line-through decoration-2" : "text-ink"}`}>
          {labelOf(r, today)}
        </span>
        <span
          className={`block text-base ${
            answered
              ? "font-semibold text-muted"
              : when.days > RED_AFTER_DAYS_LATE
                ? "font-bold text-red-800"
                : "font-medium text-muted"
          }`}
        >
          {done
            ? r.resultEvent
              ? `Done · recorded “${EVENT_LABELS[r.resultEvent.type]}”`
              : "Done"
            : snoozed
              ? askAgainText(toIsoDate(r.snoozedUntil!), today)
              : when.text}
        </span>
      </Link>
      <DoneButton
        id={r.id}
        type={r.type}
        done={answered}
        birthOverdue={birthOverdue(r, today)}
        afterCrossing={r.sourceEvent?.type === "SERVED"}
        birthMin={serviceDateFor(toIsoDate(r.dueDate), r.animal.type)}
        today={today}
        askNow={!answered && birthOverdue(r, today)}
        hideQuestion
      />
    </li>
  );
}

function TodayList() {
  return measure("page /today", TodayListImpl, { page: true });
}

/** Just signed up with Google (maybe outside Nigeria): when reminders come. */
async function WelcomeNote({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if ((await searchParams).welcome !== "google") return null;
  return <TimeZoneNote className="mb-4" />;
}
