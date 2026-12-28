import { MessagesBell } from "@/components/MessagesBell";
import Link from "next/link";
import { Suspense } from "react";
import { AnimalIcon } from "@/components/AnimalIcon";
import { AppShell } from "@/components/AppNav";
import { NextStep } from "@/components/EmptyState";
import { AnimalListSkeleton } from "@/components/PageLoading";
import { HerdIcon, PlusIcon } from "@/components/Icons";
import { LinkPendingOverlay } from "@/components/LinkPending";
import { InstallPrompt } from "@/components/install/InstallPrompt";
import { StatusBadge } from "@/components/StatusBadge";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { requireUser } from "@/lib/session";
import { ANIMAL_TYPES, TYPE_LABELS, toIsoDate, todayInNigeria } from "@/lib/animals";
import { STATUS_LABELS, computeStatus, formatDate, type StatusResult } from "@/lib/breeding";
import {
  RED_AFTER_DAYS_LATE,
  askAgainText,
  asksAboutBirth,
  isWaiting,
  jobDate,
  lateness,
  reminderLabel,
} from "@/lib/reminders";

export const metadata = { title: "My animals · Bredda" };

export default function AnimalsPage() {
  return (
    <AppShell current="/animals" bell={<MessagesBell />}>
      <main>
        {/* Add is in the bottom bar, Log out is in Settings. */}
        <h1 className="mb-4 text-4xl font-extrabold tracking-tight">My animals</h1>
        <Suspense fallback={<AnimalListSkeleton />}>
          <AnimalList />
        </Suspense>
      </main>
    </AppShell>
  );
}

type Job = { text: string; daysLate: number };

/** "Check for heat, 25 days late"; "Has she given birth? 17 days late". */
function jobLine(label: string, when: string): string {
  return label.endsWith("?") ? `${label} ${when}` : `${label}, ${when}`;
}

/** Shown under her name when she has no job. */
function statusLine(status: StatusResult | null): string {
  if (!status) return "Male · no jobs";
  if (status.dueDate) return `${STATUS_LABELS[status.status]}, due ${formatDate(status.dueDate)}`;
  // Not crossed: her page asks "When did you cross her?".
  if (status.status === "OPEN") return "Add the day you crossed her";
  return `${STATUS_LABELS[status.status]} · no jobs`;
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
      // The latest events are enough to work out the current status.
      breedingEvents: {
        select: { type: true, date: true, createdAt: true },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: 20,
      },
      // Her next job. A done "Get ready for birth" counts again once her birth is
      // overdue ("Has she given birth?").
      reminders: {
        where: { OR: [{ status: "PENDING" }, { type: "BIRTH_DUE", status: "DONE", resultEventId: null }] },
        orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
        take: 5,
        select: { type: true, dueDate: true, status: true, resultEventId: true, snoozedUntil: true },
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

  const rows = animals.map((a) => {
    const status = a.sex === "FEMALE" ? computeStatus(a.breedingEvents, a.type, today) : null;
    // Her soonest job, counted from the expected birth date for "Has she given birth?".
    const job = a.reminders
      .filter(
        (r) =>
          r.status === "PENDING" ||
          (status !== null &&
            asksAboutBirth(
              { type: r.type, status: r.status, dueDate: toIsoDate(r.dueDate), resultEventId: r.resultEventId },
              status,
              a.type,
              today,
            )),
      )
      .map((r) => {
        const due = toIsoDate(r.dueDate);
        const waitUntil = r.snoozedUntil && toIsoDate(r.snoozedUntil);
        return { r, due, waitUntil, at: jobDate(r.type, due, a.type, today, waitUntil) };
      })
      .sort((x, y) => x.at.localeCompare(y.at))[0];
    let next: Job | null = null;
    if (job) {
      const l = lateness(today, job.at);
      const when = l.days === 0 && job.at === today ? "due today" : l.text;
      const label = reminderLabel(job.r.type, job.due, a.type, today);
      next =
        // "Not sure" on a pregnancy check: "We'll ask you again on 31 Dec".
        job.r.type === "PREGNANCY_CHECK" && job.waitUntil && isWaiting(job.waitUntil, today)
          ? { text: `${label} · ${askAgainText(job.waitUntil)}`, daysLate: 0 }
          : { text: jobLine(label, when), daysLate: l.days };
    }
    return { a, status, next };
  });

  return (
    <div className="space-y-7">
      {/* Offers to put Bredda on the phone (after a male is added, or on the next visit after a
          female: a new female opens on her own page instead). */}
      <InstallPrompt />
      {ANIMAL_TYPES.map((type) => {
        // Animals with late jobs first, the latest at the top; then by name.
        const group = rows
          .filter((row) => row.a.type === type)
          .sort((x, y) => (y.next?.daysLate ?? 0) - (x.next?.daysLate ?? 0));
        if (group.length === 0) return null;
        return (
          <section key={type}>
            <h2 className="mb-1 flex items-center gap-2 text-xl font-extrabold tracking-tight">
              <AnimalIcon type={type} className="h-6 w-6 text-brand-700" />
              {TYPE_LABELS[type].many}
              <span className="text-muted">({group.length})</span>
            </h2>
            <ul className="divide-y-2 divide-line border-y-2 border-line">
              {group.map(({ a, status, next }) => (
                <li key={a.id}>
                  <Link
                    href={`/animals/${a.id}`}
                    className="relative flex min-h-[4.5rem] items-center gap-3 py-2.5 active:bg-black/5"
                  >
                    <LinkPendingOverlay />
                    {/* Name, tag and label on the first line; the job gets the whole width below,
                        so neither wraps badly on a 360px phone. */}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2">
                        <span className="min-w-0 flex-1">
                          <span className="break-words text-xl font-extrabold leading-tight">
                            {a.name ?? `Tag ${a.tagNumber}`}
                          </span>
                          {a.name && a.tagNumber && (
                            <span className="whitespace-nowrap text-base font-semibold text-muted"> · Tag {a.tagNumber}</span>
                          )}
                        </span>
                        {status && <StatusBadge status={status.status} dueDate={status.dueDate} today={today} small />}
                      </span>
                      <span
                        className={`mt-0.5 block text-base font-semibold leading-snug ${
                          next && next.daysLate > RED_AFTER_DAYS_LATE ? "text-red-800" : "text-muted"
                        }`}
                      >
                        {next ? next.text : statusLine(status)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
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
