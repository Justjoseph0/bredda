import Link from "next/link";
import { Suspense } from "react";
import { logout } from "@/app/actions/auth";
import { AnimalAvatar, AnimalIcon } from "@/components/AnimalIcon";
import { AppShell } from "@/components/AppNav";
import { EmptyState, ListSkeleton } from "@/components/EmptyState";
import { HerdIcon } from "@/components/Icons";
import { LinkPendingOverlay, LinkSpinner, SubmitButton } from "@/components/LinkPending";
import { EventLogger } from "@/components/EventLogger";
import { DueStrip, StatusBadge } from "@/components/StatusBadge";
import { card, primaryButton, secondaryButton } from "@/components/styles";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { requireUser } from "@/lib/session";
import { ANIMAL_TYPES, SEX_LABELS, TYPE_LABELS, animalLabel, formatAge, todayInNigeria } from "@/lib/animals";
import { computeStatus } from "@/lib/breeding";

export const metadata = { title: "My animals · Bredda" };

export default function AnimalsPage() {
  return (
    <AppShell current="/animals">
      <main>
        <div className="mb-5 flex items-center justify-between gap-3">
          <h1 className="text-3xl font-extrabold tracking-tight">My animals</h1>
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
          + Add animal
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
    },
  });

  if (animals.length === 0) {
    return (
      <EmptyState
        icon={<HerdIcon className="h-8 w-8" />}
        title="No animals yet"
        action={
          <Link href="/animals/new" className={secondaryButton}>
            Add your first animal
          </Link>
        }
      >
        You have not added any animals yet. Tap <strong className="text-ink">Add animal</strong> to start.
      </EmptyState>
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
            <h2 className="mb-3 flex items-center gap-2 text-xl font-extrabold tracking-tight">
              <AnimalIcon type={type} className="h-6 w-6 text-brand-700" />
              {TYPE_LABELS[type].many} ({group.length})
            </h2>
            <ul className="space-y-3">
              {group.map((a) => {
                const isFemale = a.sex === "FEMALE";
                const status = isFemale ? computeStatus(a.breedingEvents, a.type, today) : null;
                return (
                  <li key={a.id} className={card}>
                    <Link href={`/animals/${a.id}`} className="relative block rounded-3xl p-4 active:bg-stone-50">
                      <LinkPendingOverlay />
                      <span className="flex items-start gap-3">
                        <AnimalAvatar type={a.type} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-2">
                            <span className="min-w-0 break-words text-xl font-extrabold leading-tight">
                              {animalLabel(a)}
                            </span>
                            {status && (
                              <StatusBadge status={status.status} dueDate={status.dueDate} today={today} />
                            )}
                          </span>
                          <span className="mt-1 block text-base font-medium text-muted">
                            {a.name && a.tagNumber && <>Tag {a.tagNumber} · </>}
                            {SEX_LABELS[a.sex]} · {formatAge(a.dateOfBirth, a.dobIsEstimated)}
                          </span>
                        </span>
                      </span>
                      {status?.dueDate && (
                        <span className="mt-3 block">
                          <DueStrip dueDate={status.dueDate} today={today} />
                        </span>
                      )}
                    </Link>
                    {isFemale && (
                      <div className="border-t border-line p-4 pt-3">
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
