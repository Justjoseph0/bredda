import Link from "next/link";
import { Suspense } from "react";
import { logout } from "@/app/actions/auth";
import { primaryButton } from "@/components/styles";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { ANIMAL_TYPES, SEX_LABELS, TYPE_LABELS, formatAge } from "@/lib/animals";

export const metadata = { title: "My animals · Bredda" };

export default function AnimalsPage() {
  return (
    <main>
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
  const animals = await prisma.animal.findMany({
    where: { userId: user.id },
    orderBy: [{ name: "asc" }, { tagNumber: "asc" }],
    select: { id: true, name: true, tagNumber: true, type: true, sex: true, dateOfBirth: true, dobIsEstimated: true },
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
        return (
          <section key={type}>
            <h2 className="mb-3 text-2xl font-bold">
              <span aria-hidden>{TYPE_LABELS[type].emoji}</span> {TYPE_LABELS[type].many} ({group.length})
            </h2>
            <ul className="space-y-3">
              {group.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/animals/${a.id}/edit`}
                    className="block rounded-xl border-2 border-stone-200 bg-white p-4 active:bg-stone-100"
                  >
                    <span className="block text-xl font-semibold">
                      {a.name ?? `Tag ${a.tagNumber}`}
                      {a.name && a.tagNumber && <span className="font-normal text-stone-600"> · Tag {a.tagNumber}</span>}
                    </span>
                    <span className="mt-1 block text-lg text-stone-700">
                      {SEX_LABELS[a.sex]} · {formatAge(a.dateOfBirth, a.dobIsEstimated)}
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
