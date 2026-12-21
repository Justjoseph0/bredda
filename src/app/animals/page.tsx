import Link from "next/link";
import { Suspense } from "react";
import { logout } from "@/app/actions/auth";
import { AnimalAvatar, AnimalIcon } from "@/components/AnimalIcon";
import { AppShell } from "@/components/AppNav";
import { ListSkeleton, NextStep } from "@/components/EmptyState";
import { CalendarIcon, ClockIcon, HerdIcon, PlusIcon } from "@/components/Icons";
import { LinkPendingOverlay, LinkSpinner, SubmitButton } from "@/components/LinkPending";
import { EventLogger } from "@/components/EventLogger";
import { StatusBadge, daysToGo } from "@/components/StatusBadge";
import { primaryButton } from "@/components/styles";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { requireUser } from "@/lib/session";
import { ANIMAL_TYPES, SEX_LABELS, TYPE_LABELS, animalLabel, formatAge, toIsoDate, todayInNigeria } from "@/lib/animals";
import { computeStatus, formatDate, relativeDays } from "@/lib/breeding";
import { asksAboutBirth, reminderLabel, reminderWhen } from "@/lib/reminders";

export const metadata = { title: "My animals · Bredda" };

export default function AnimalsPage() {
  return (
    <AppShell current="/animals">
      <main>
        <div className="mb-5 flex items-center justify-between gap-3">
          <h1 className="text-4xl font-extrabold tracking-tight">My animals</h1>
          <form action={logout}>
            <SubmitButton
              pendingLabel="Logging out…"
              className="h-11 rounded-full px-4 text-base font-bold text-muted ring-1 ring-line active:bg-black/5"
            >
              Log out
            </SubmitButton>
          </form>
        </div>

        <Link href="/animals/new" className={`${primaryButton} mb-8`}>
          <PlusIcon className="h-6 w-6" />
          Add animal
          <LinkSpinner className="-mr-7" />
        </Link>

        <Suspense fallback={<ListSkeleton label="Loading your animals…" rows={4} />}>
          <AnimalList />
        </Suspense>
      </main>
    </AppShell>
  );
}

async function AnimalListImpl() {
  const user = await requireUser();
  const today = todayInNigeria();
  const animals = await prisma.animal.findMany({
    where: { userId: user.id },
    orderBy: [{ name: "asc" }, { tagNumber: "asc" }],
    select: {
      id: true,
      name: true,
      tagNumber: true,
      type: true,
      sex: true,
      dateOfBirth: true,
      dobIsEstimated: true,
      // The latest events are enough to work out the current status.
      breedingEvents: {
        select: { type: true, date: true, createdAt: true },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: 20,
      },
      // Her next job, shown on the row. A done "Get ready for birth" counts again once
      // her birth is overdue ("Has she given birth?").
      reminders: {
        where: { OR: [{ status: "PENDING" }, { type: "BIRTH_DUE", status: "DONE", resultEventId: null }] },
        orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
        take: 5,
        select: { type: true, dueDate: true, status: true, resultEventId: true },
      },
    },
  });

  if (animals.length === 0) {
    return (
      <NextStep
        icon={<HerdIcon className="h-7 w-7" />}
        title="Add your first animal"
        text="Add your sows, does and cows. Bredda then reminds you when to check for heat, check if she is pregnant, and get ready for birth."
        href="/animals/new"
        button={
          <>
            <PlusIcon className="h-6 w-6" />
            Add an animal
          </>
        }
      />
    );
  }

  return (
    <div className="space-y-9">
      {ANIMAL_TYPES.map((type) => {
        const group = animals.filter((a) => a.type === type);
        if (group.length === 0) return null;
        const males = group
          .filter((a) => a.sex === "MALE")
          .map((a) => ({ id: a.id, label: animalLabel(a) }));
        return (
          <section key={type}>
            <h2 className="mb-2 flex items-center gap-2 text-2xl font-extrabold tracking-tight">
              <AnimalIcon type={type} className="h-7 w-7 text-brand-700" />
              {TYPE_LABELS[type].many}
              <span className="text-muted">({group.length})</span>
            </h2>
            <ul className="divide-y-2 divide-line border-y-2 border-line">
              {group.map((a) => {
                const isFemale = a.sex === "FEMALE";
                const status = isFemale ? computeStatus(a.breedingEvents, a.type, today) : null;
                const next = a.reminders.find(
                  (r) =>
                    r.status === "PENDING" ||
                    (status !== null &&
                      asksAboutBirth(
                        { type: r.type, status: r.status, dueDate: toIsoDate(r.dueDate), resultEventId: r.resultEventId },
                        status,
                        a.type,
                        today,
                      )),
                );
                const nextDue = next ? toIsoDate(next.dueDate) : null;
                const nextLate = nextDue !== null && nextDue < today;
                return (
                  <li key={a.id} className="py-4">
                    <Link href={`/animals/${a.id}`} className="relative flex items-start gap-3 rounded-2xl active:bg-black/5">
                      <LinkPendingOverlay />
                      <AnimalAvatar type={a.type} size="lg" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0 break-words text-2xl font-extrabold leading-tight">
                            {animalLabel(a)}
                          </span>
                          {status && <StatusBadge status={status.status} dueDate={status.dueDate} today={today} />}
                        </span>
                        <span className="mt-0.5 block text-base font-semibold text-muted">
                          {a.name && a.tagNumber && <>Tag {a.tagNumber} · </>}
                          {SEX_LABELS[a.sex]} · {formatAge(a.dateOfBirth, a.dobIsEstimated)}
                        </span>
                        {next && nextDue && (
                          <span
                            className={`mt-2 flex items-start gap-1.5 text-lg font-bold ${
                              nextLate ? "text-red-800" : "text-ink"
                            }`}
                          >
                            <ClockIcon className="mt-1 h-5 w-5 shrink-0" />
                            <span>
                              Next: {reminderLabel(next.type, nextDue, a.type, today)}
                              <span className="block font-semibold">
                                {nextLate
                                  ? reminderWhen(today, nextDue).text
                                  : `${formatDate(nextDue)} · ${relativeDays(today, nextDue)}`}
                              </span>
                            </span>
                          </span>
                        )}
                        {status?.dueDate && (
                          <span className="mt-1 flex items-start gap-1.5 text-lg font-bold text-ink">
                            <CalendarIcon className="mt-1 h-5 w-5 shrink-0" />
                            <span>
                              Birth due {formatDate(status.dueDate)}
                              <span className="block font-semibold">{daysToGo(today, status.dueDate)}</span>
                            </span>
                          </span>
                        )}
                      </span>
                    </Link>
                    {isFemale && (
                      <div className="mt-3">
                        <EventLogger
                          animalId={a.id}
                          animalLabel={animalLabel(a)}
                          types={["IN_HEAT", "SERVED"]}
                          males={males}
                          today={today}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function AnimalList() {
  return measure("page /animals", AnimalListImpl, { page: true });
}
