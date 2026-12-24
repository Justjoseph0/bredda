import { Suspense } from "react";
import { redirect } from "next/navigation";
import { saveAboutYou, skipAboutYou } from "@/app/actions/about-you";
import { AboutYouFields } from "@/components/AboutYouFields";
import { AppShell } from "@/components/AppNav";
import { SubmitButton } from "@/components/LinkPending";
import { card, primaryButton, secondaryButton } from "@/components/styles";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";

// Asked once, right after the farmer saves their first animal. Skip is always there.

export const metadata = { title: "About you · Bredda" };

export default function AboutYouPage({ searchParams }: PageProps<"/about-you">) {
  return (
    <AppShell current={null}>
      <main>
        <Suspense fallback={null}>
          <Content searchParams={searchParams} />
        </Suspense>
      </main>
    </AppShell>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/about-you">["searchParams"] }) {
  const user = await requireUser();
  const sp = await searchParams;
  const raw = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  const next = raw && /^\/animals(\/[A-Za-z0-9_-]+)?$/.test(raw) ? raw : "/today";
  const me = await prisma.user.findUnique({ where: { id: user.id }, select: { name: true, state: true, profileAskedAt: true } });
  // Asked only once: afterwards it lives in Settings.
  if (!me || me.profileAskedAt) redirect(next);

  return (
    <>
      <h1 className="mb-2 text-3xl font-extrabold tracking-tight">Your animal is saved</h1>
      <p className="mb-5 text-lg text-muted">One quick question. You can skip it, or change it later in Settings.</p>
      <form action={saveAboutYou} className={`${card} space-y-5 p-5`}>
        <input type="hidden" name="next" value={next} />
        <AboutYouFields name={me.name} state={me.state} />
        {/* Side by side, so Skip is on screen without scrolling. */}
        <div className="grid grid-cols-2 gap-3">
          <SubmitButton pendingLabel="Saving…" className={primaryButton}>
            Save
          </SubmitButton>
          <button type="submit" formAction={skipAboutYou} formNoValidate className={secondaryButton}>
            Skip
          </button>
        </div>
      </form>
    </>
  );
}
