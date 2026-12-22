import Link from "next/link";
import { EarTag } from "@/components/landing/EarTag";
import { LogoMark } from "@/components/Logo";

// Logged-in visitors are sent straight to /today by proxy.ts.
// One idea: the ear tag, bright yellow on laterite red-brown. The tag is the only strong colour.

// The ! beats the app-wide amber ring in globals.css, which would be weak on this red-brown.
const focusRing = "focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#f6efe4]!";

export default function Home() {
  return (
    <main className="min-h-dvh bg-[#6b2a1a] text-[#f6efe4]">
      <div className="mx-auto max-w-6xl px-5 md:px-10">
        <header className="flex h-20 items-center justify-between">
          <Link
            href="/"
            aria-label="Bredda home"
            className={`-ml-1 inline-flex items-center gap-2.5 rounded-md p-1 transition-opacity hover:opacity-75 active:opacity-55 ${focusRing}`}
          >
            <LogoMark tone="light" className="h-9 w-9" />
            <span className="text-2xl font-extrabold tracking-tight">Bredda</span>
          </Link>
          <Link
            href="/login"
            className={`-mr-3 inline-flex h-12 items-center rounded-[4px] px-3 text-lg font-bold underline decoration-[#f6efe4]/50 decoration-2 underline-offset-[6px] transition-colors hover:bg-[#f6efe4]/15 hover:decoration-[#f6efe4] active:bg-[#f6efe4]/30 ${focusRing}`}
          >
            Log in
          </Link>
        </header>

        <section className="grid min-h-[calc(100svh-5rem)] content-center items-center gap-6 pb-12 pt-2 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:gap-16 md:pb-20">
          <div className="flex justify-center md:order-2">
            {/* On short phones the tag gives up room so the headline, line and button still fit. */}
            <EarTag className="w-[max(8rem,min(74vw,17.5rem,calc((100svh-25.5rem)/1.25)))] shrink-0 md:w-[29.5rem]" />
          </div>

          <div className="md:order-1">
            <h1 className="text-[min(3.3rem,15.5vw)] font-extrabold leading-[0.95] tracking-tight sm:text-7xl md:text-[6.5rem]">
              Know when she’s due.
            </h1>
            <p className="mt-5 max-w-md text-pretty text-xl leading-snug text-[#ecdacd] md:mt-7 md:text-2xl">
              Write down the day you crossed her. Bredda tells you what to do next.
            </p>
            <Link
              href="/signup"
              className={`mt-8 inline-flex h-16 w-full items-center justify-center rounded-[4px] bg-[#f6efe4] px-9 text-xl font-bold text-[#5a2315] transition-[background-color,color,box-shadow,transform] duration-150 hover:bg-transparent hover:text-[#f6efe4] hover:shadow-[inset_0_0_0_3px_#f6efe4] active:translate-y-0.5 active:scale-[0.98] active:bg-[#f6efe4]/25 active:text-[#f6efe4] active:shadow-[inset_0_0_0_3px_#f6efe4] sm:w-auto md:mt-10 ${focusRing}`}
            >
              Create account
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
