"use client";

// An admin page that cannot load (most often: the connection to the database dropped) shows this
// inside the admin frame, with Try again, instead of a broken page.
import { useEffect } from "react";
import { SignalIcon } from "@/components/Icons";
import { Panel, smallButton } from "@/components/admin/ui";

export default function AdminPageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.warn("[admin] a page could not load:", error instanceof Error ? ((error as Error & { digest?: string }).digest ?? error.message) : error);
  }, [error]);
  return (
    <Panel className="mx-auto max-w-xl text-center">
      <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-800">
        <SignalIcon className="h-7 w-7" />
      </span>
      <h1 className="text-2xl font-extrabold text-ink">This page did not load</h1>
      <p className="mt-2 text-lg text-muted">Bredda could not reach the database. Check the connection, then try again.</p>
      <button type="button" onClick={() => retry()} className={`${smallButton} mt-5`}>
        Try again
      </button>
    </Panel>
  );
}
