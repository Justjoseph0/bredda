import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteAnimal, updateAnimal } from "@/app/actions/animals";
import { AnimalForm } from "@/components/AnimalForm";
import { DeleteAnimalButton } from "@/components/DeleteAnimalButton";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { ageInMonths, toIsoDate } from "@/lib/animals";

export const metadata = { title: "Edit animal · Bredda" };

export default function EditAnimalPage({ params }: PageProps<"/animals/[id]/edit">) {
  return (
    <main>
      <h1 className="mb-6 text-3xl font-bold">Edit animal</h1>
      <Suspense fallback={<p className="text-center text-lg text-stone-600">Loading…</p>}>
        <EditAnimal params={params} />
      </Suspense>
    </main>
  );
}

async function EditAnimal({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const animal = await prisma.animal.findFirst({ where: { id, userId: user.id } });
  if (!animal) notFound();

  const months = ageInMonths(animal.dateOfBirth);
  const label = animal.name ?? `tag ${animal.tagNumber}`;
  const eventCount = await prisma.breedingEvent.count({ where: { animalId: animal.id } });

  return (
    <div className="space-y-10">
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
