import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteAnimal, updateAnimal } from "@/app/actions/animals";
import { AnimalForm } from "@/components/AnimalForm";
import { AppShell } from "@/components/AppNav";
import { ListSkeleton } from "@/components/EmptyState";
import { DeleteAnimalButton } from "@/components/DeleteAnimalButton";
import { prisma } from "@/lib/db";
import { measure } from "@/lib/perf";
import { requireUser } from "@/lib/session";
import { ageInMonths, toIsoDate } from "@/lib/animals";
import { MessagesBell } from "@/components/MessagesBell";

export const metadata = { title: "Edit animal · Bredda" };

export default function EditAnimalPage({ params }: PageProps<"/animals/[id]/edit">) {
  return (
    <AppShell current="/animals" bell={<MessagesBell />}>
      <main>
        <h1 className="mb-5 text-3xl font-extrabold tracking-tight">Edit animal</h1>
        <Suspense fallback={<ListSkeleton label="Loading…" rows={3} />}>
          <EditAnimal params={params} />
        </Suspense>
      </main>
    </AppShell>
  );
}

async function EditAnimalImpl({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  // The event count comes back in the same query as the animal.
  const animal = await prisma.animal.findFirst({
    where: { id, userId: user.id },
    include: { _count: { select: { breedingEvents: true } } },
  });
  if (!animal) notFound();

  const months = ageInMonths(animal.dateOfBirth);
  const label = animal.name ?? `tag ${animal.tagNumber}`;
  const eventCount = animal._count.breedingEvents;

  return (
    <div className="space-y-8">
      <AnimalForm
        action={updateAnimal.bind(null, animal.id)}
        submitLabel="Save changes"
        cancelHref={`/animals/${animal.id}`}
        initial={{
          name: animal.name ?? "",
          tagNumber: animal.tagNumber ?? "",
          type: animal.type,
          sex: animal.sex,
          ageMode: animal.dobIsEstimated ? "age" : "dob",
          dateOfBirth: toIsoDate(animal.dateOfBirth),
          ageYears: String(Math.floor(months / 12)),
          ageMonths: String(months % 12),
        }}
      />
      <DeleteAnimalButton animalLabel={label} eventCount={eventCount} onDelete={deleteAnimal.bind(null, animal.id)} />
    </div>
  );
}

function EditAnimal(props: { params: Promise<{ id: string }> }) {
  return measure("page /animals/[id]/edit", () => EditAnimalImpl(props), { page: true });
}
