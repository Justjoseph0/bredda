import Link from "next/link";
import { primaryButton, secondaryButton } from "@/components/styles";

// Logged-in visitors are sent straight to /animals by proxy.ts.
export default function Home() {
  return (
    <main className="flex min-h-[80dvh] flex-col justify-center gap-10">
      <div className="text-center">
        <p className="text-6xl" aria-hidden>
          🐖 🐐 🐄
        </p>
        <h1 className="mt-6 text-4xl font-bold text-green-800">Bredda</h1>
        <p className="mt-3 text-xl text-stone-700">Keep track of your pigs, goats and cattle.</p>
      </div>
      <div className="space-y-4">
        <Link href="/signup" className={primaryButton}>
          Create account
        </Link>
        <Link href="/login" className={secondaryButton}>
          Log in
        </Link>
      </div>
    </main>
  );
}
