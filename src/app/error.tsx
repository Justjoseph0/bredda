"use client";

// When a page cannot be loaded (most often: the connection to the database dropped), the farmer
// sees this with "Try again", instead of a broken page. Admin pages have their own (admin/error.tsx).
import { useEffect } from "react";
import { SignalIcon } from "@/components/Icons";
import { Logo } from "@/components/Logo";
import { EmptyState } from "@/components/EmptyState";
import { primaryButton } from "@/components/styles";

export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.warn("[bredda] a page could not load:", error instanceof Error ? ((error as Error & { digest?: string }).digest ?? error.message) : error);
  }, [error]);
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pt-3">
      <header className="mb-6 flex h-14 items-center">
        <Logo />
      </header>
      <main>
        <EmptyState
          icon={<SignalIcon className="h-8 w-8" />}
          title="This page did not load"
          action={
            <button type="button" onClick={() => retry()} className={primaryButton}>
              Try again
            </button>
          }
        >
          Check your internet, then try again. Nothing you saved is lost.
        </EmptyState>
      </main>
    </div>
  );
}
