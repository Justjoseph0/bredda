import Link from "next/link";
import { Suspense } from "react";
import { logout } from "@/app/actions/auth";
import { AppNav } from "@/components/AppNav";
import { EventLogger } from "@/components/EventLogger";
import { DueDate, StatusBadge } from "@/components/StatusBadge";
import { primaryButton } from "@/components/styles";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { ANIMAL_TYPES, SEX_LABELS, TYPE_LABELS, animalLabel, formatAge, todayInNigeria } from "@/lib/animals";
import { computeStatus } from "@/lib/breeding";

export const metadata = { title: "My animals · Bredda" };

export default function AnimalsPage() {
  return (
    <main>
      <AppNav current="/animals" />
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-3xl font-bold">My animals</h1>
        <form action={logout}>
          <button type="submit" className="h-12 rounded-xl px-3 text-lg text-stone-700 underline">
            Log out
          </button>
        </form>
      </div>

      <Link href="/animals/new" className={`${primaryButton} mb-8`}>
        + Add animal
      </Link>

      <Suspense fallback={<p className="text-center text-lg text-stone-600">Loading your animals…</p>}>
        <AnimalList />
      </Suspense>
    </main>
  );
}

async function AnimalList() {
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
      <p className="rounded-xl bg-white p-6 text-center text-lg text-stone-700">
        You have not added any animals yet. Tap <strong>Add animal</strong> to start.
      </p>
    );
  }

  return (
    <div className="space-y-8">
      {ANIMAL_TYPES.map((type) => {
        const group = animals.filter((a) => a.type === type);
        if (group.length === 0) return null;
        const males = group
          .filter((a) => a.sex === "MALE")
          .map((a) => ({ id: a.id, label: animalLabel(a) }));
        return (
          <section key={type}>
            <h2 className="mb-3 text-2xl font-bold">
              <span aria-hidden>{TYPE_LABELS[type].emoji}</span> {TYPE_LABELS[type].many} ({group.length})
            </h2>
            <ul className="space-y-3">
              {group.map((a) => {
                const isFemale = a.sex === "FEMALE";
                const status = isFemale ? computeStatus(a.breedingEvents, a.type, today) : null;
                return (
                  <li key={a.id} className="rounded-xl border-2 border-stone-200 bg-white">
                    <Link href={`/animals/${a.id}`} className="block p-4 active:bg-stone-100">
                      <span className="flex items-start justify-between gap-2">
                        <span className="text-xl font-semibold">
                          {animalLabel(a)}
                          {a.name && a.tagNumber && (
                            <span className="font-normal text-stone-600"> · Tag {a.tagNumber}</span>
                          )}
                        </span>
                        {status && <StatusBadge status={status.status} />}
                      </span>
                      <span className="mt-1 block text-lg text-stone-700">
                        {SEX_LABELS[a.sex]} · {formatAge(a.dateOfBirth, a.dobIsEstimated)}
                      </span>
                      {status?.dueDate && (
                        <span className="mt-1 block text-lg font-semibold text-stone-900">
                          <DueDate dueDate={status.dueDate} today={today} />
                        </span>
                      )}
                    </Link>
                    {isFemale && (
                      <div className="border-t-2 border-stone-100 p-4 pt-3">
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
