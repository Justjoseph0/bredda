import { Suspense } from "react";
import { createAnimal } from "@/app/actions/animals";
import { AnimalForm } from "@/components/AnimalForm";
import { AppShell } from "@/components/AppNav";
import { measure } from "@/lib/perf";
import { requireUser } from "@/lib/session";
import { MessagesBell } from "@/components/MessagesBell";

export const metadata = { title: "Add animal · Bredda" };

export default function NewAnimalPage() {
  return (
    <AppShell current="/animals/new" bell={<MessagesBell />}>
      <main>
        <h1 className="text-3xl font-extrabold tracking-tight">Add animal</h1>
        <p className="mb-5 mt-1 text-lg text-muted">Tell us a little about it. You can change this later.</p>
        <AnimalForm action={createAnimal} submitLabel="Save animal" />
        <Suspense fallback={null}>
          <LoginCheck />
        </Suspense>
      </main>
    </AppShell>
  );
}

// Sends logged-out visitors to the login page before they fill in the form.
async function LoginCheckImpl() {
  await requireUser();
  return null;
}

function LoginCheck() {
  return measure("page /animals/new", LoginCheckImpl, { page: true });
}
