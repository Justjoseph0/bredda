import Link from "next/link";
import { closeMessage } from "@/app/actions/messages";
import { SubmitButton } from "@/components/LinkPending";

/** The newest message from Bredda not read yet, on Today, until the farmer opens or closes it. */
export function MessageBanner({ id, title, body }: { id: string; title: string; body: string }) {
  return (
    <section aria-label="Message from Bredda" className="mb-5 rounded-3xl border-2 border-accent-400 bg-accent-50 p-4">
      <p className="text-sm font-extrabold uppercase tracking-wide text-accent-900">From Bredda</p>
      <h2 className="mt-1 text-xl font-extrabold text-ink">{title}</h2>
      <p className="mt-1 text-lg text-ink">{body}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Link href="/messages" className="flex h-12 items-center justify-center rounded-2xl bg-action text-lg font-bold text-paper active:bg-action-press">
          Open
        </Link>
        <form action={closeMessage}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton pendingLabel="Closing…" className="h-12 w-full rounded-2xl border-2 border-brand-800 bg-white text-lg font-bold text-brand-800 active:bg-brand-50">
            Close
          </SubmitButton>
        </form>
      </div>
    </section>
  );
}
