import { Suspense } from "react";
import { createAnimal } from "@/app/actions/animals";
import { AnimalForm } from "@/components/AnimalForm";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Add animal · Bredda" };

export default function NewAnimalPage() {
  return (
    <main>
      <h1 className="mb-6 text-3xl font-bold">Add animal</h1>
      <AnimalForm action={createAnimal} submitLabel="Save animal" />
      <Suspense fallback={null}>
        <LoginCheck />
      </Suspense>
    </main>
  );
}

// Sends logged-out visitors to the login page before they fill in the form.
async function LoginCheck() {
  await requireUser();
  return null;
}
