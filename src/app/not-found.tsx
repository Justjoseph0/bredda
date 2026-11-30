import Link from "next/link";
import { HerdIcon } from "@/components/Icons";
import { Logo } from "@/components/Logo";
import { EmptyState } from "@/components/EmptyState";
import { primaryButton } from "@/components/styles";

export default function NotFound() {
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pt-3">
      <header className="mb-6 flex h-14 items-center">
        <Logo />
      </header>
      <main>
        <EmptyState
          icon={<HerdIcon className="h-8 w-8" />}
          title="Page not found"
          action={
            <Link href="/animals" className={primaryButton}>
              Go to my animals
            </Link>
          }
        >
          This animal or page does not exist.
        </EmptyState>
      </main>
    </div>
  );
}
