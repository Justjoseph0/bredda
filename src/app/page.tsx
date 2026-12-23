import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { DueCalculator } from "@/components/landing/DueCalculator";
import { EarTag } from "@/components/landing/EarTag";
import { SowPhoto } from "@/components/landing/SowPhoto";
import { LogoMark } from "@/components/Logo";
import { todayInNigeria } from "@/lib/animals";
import { signupMode, supportWhatsAppLink } from "@/lib/verification";
import todayScreen from "../../public/landing/today-screen.png";

// Logged-in visitors are sent straight to /today by proxy.ts.
// One idea: the ear tag, bright yellow on laterite red-brown. The tag is the only strong colour.

// The ! beats the app-wide amber ring in globals.css, which would be weak on this red-brown.
const focusRing = "focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-paper!";

export default function Home() {
  return (
    <main className="min-h-dvh overflow-x-clip bg-brand-800 text-paper">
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
            className={`-mr-3 inline-flex h-12 items-center rounded-[4px] px-3 text-lg font-bold underline decoration-paper/50 decoration-2 underline-offset-[6px] transition-colors hover:bg-paper/15 hover:decoration-paper active:bg-paper/30 ${focusRing}`}
          >
            Log in
          </Link>
        </header>

        <section className="grid min-h-[calc(100svh-5rem)] content-center items-center gap-6 pb-12 pt-2 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:gap-16 md:pb-20">
          <div className="flex justify-center md:order-2">
            {/* On short phones the tag gives up room so the headline, line and button still fit.
                From md up it takes 80% of its column, leaving room to swing, and grows into the
                page margin on wide screens, up to 29.5rem. It must never push the page sideways. */}
            <EarTag className="w-[max(8rem,min(74vw,17.5rem,calc((100svh-25.5rem)/1.25)))] shrink-0 md:w-[min(29.5rem,calc(80%+max(0px,100vw-72rem)))]" />
          </div>

          <div className="md:order-1">
            <h1 className="text-[min(3.3rem,15.5vw)] font-extrabold leading-[0.95] tracking-tight sm:text-7xl md:text-[6.5rem]">
              Know when she’s due.
            </h1>
            <p className="mt-5 max-w-md text-pretty text-xl leading-snug text-paper-muted md:mt-7 md:text-2xl">
              Write down the day you crossed her. Bredda tells you what to do next.
            </p>
            <Link
              href="/signup"
              className={`mt-8 inline-flex h-16 w-full items-center justify-center rounded-[4px] bg-paper px-9 text-xl font-bold text-brand-900 transition-[background-color,color,box-shadow,transform] duration-150 hover:bg-transparent hover:text-paper hover:inset-ring-3 hover:inset-ring-paper active:translate-y-0.5 active:scale-[0.98] active:bg-paper/25 active:text-paper active:inset-ring-3 active:inset-ring-paper sm:w-auto md:mt-10 ${focusRing}`}
            >
              Create account
            </Link>
          </div>
        </section>
      </div>

      <SowPhoto />

      {/* Below the first screen. Reads today's date and the support number for each visit. */}
      <Suspense fallback={<div className="min-h-[200svh]" aria-hidden />}>
        <BelowTheFold />
      </Suspense>
    </main>
  );
}

const rule = "border-t border-paper/20";

async function BelowTheFold() {
  await connection();
  // Follows the real sign-up mode, so the page never asks for an invite code once SMS codes are on.
  const mode = signupMode();
  const whatsapp = supportWhatsAppLink(
    mode === "invite" ? "Hello, I would like an invite code for Bredda." : "Hello, I need help signing up for Bredda.",
  );
  return (
    <>
      <section id="due-date" aria-label="Due date calculator" className={rule}>
        <div className="mx-auto flex min-h-svh max-w-6xl flex-col justify-center px-5 py-12 md:px-10 md:py-6">
          <DueCalculator today={todayInNigeria()} needsInvite={mode === "invite"} />
        </div>
      </section>

      <section aria-label="The Today screen" className={rule}>
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-[minmax(0,1fr)_minmax(0,21rem)] md:gap-16 md:px-10 md:py-24">
          <div>
            <h2 className="text-[2.6rem] font-extrabold leading-[0.95] tracking-tight md:text-6xl">Open it each morning.</h2>
            <p className="mt-5 max-w-md text-pretty text-xl leading-snug text-paper-muted md:text-2xl">
              The Today screen shows which animal needs you and what to do, with the most urgent job first.
            </p>
          </div>
          <div className="mx-auto w-[min(78vw,19rem)] overflow-hidden rounded-[2rem] border-[9px] border-ink bg-ink drop-shadow-tag md:w-full">
            <Image
              src={todayScreen}
              alt="Bredda's Today screen on a phone: 1 job today. Do this first: check Rosie the pig for heat, due today, with a Mark as done button. Coming up: check if Amaka is pregnant in 3 days, and Rosie in 7 days."
              sizes="(min-width: 768px) 21rem, 78vw"
              className="block h-auto w-full rounded-[1.4rem]"
            />
          </div>
        </div>
      </section>

      <footer className={rule}>
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-lg md:flex-row md:items-start md:justify-between md:px-10">
          <div className="max-w-md">
            <p className="inline-flex items-center gap-2.5 text-xl font-extrabold tracking-tight">
              <LogoMark tone="light" className="h-8 w-8" />
              Bredda
            </p>
            <p className="mt-3 text-pretty leading-snug text-paper-muted">
              Breeding dates and reminders for pig, goat, sheep, cattle and rabbit farmers in Nigeria.
            </p>
          </div>
          <div className="max-w-sm md:text-right">
            {mode === "invite" ? (
              <p className="leading-snug text-paper-muted">
                Signing up needs an invite code.
                {whatsapp && (
                  <>
                    {" "}
                    <a href={whatsapp} className={`font-bold text-paper ${footerLink}`}>
                      Ask us for one on WhatsApp
                    </a>
                    .
                  </>
                )}
              </p>
            ) : (
              <p className="leading-snug text-paper-muted">
                {mode === "sms" && "We send a code to your phone."}
                {mode === "closed" && "Sign-up is closed for now."}
                {whatsapp && (
                  <span className="mt-1 block text-base">
                    Need help?{" "}
                    <a href={whatsapp} className={`font-bold text-paper ${footerLink}`}>
                      WhatsApp us
                    </a>
                  </span>
                )}
              </p>
            )}
            <p className="mt-3 flex gap-6 md:justify-end">
              <Link href="/signup" className={`font-bold ${footerLink}`}>
                Create account
              </Link>
              <Link href="/login" className={`font-bold ${footerLink}`}>
                Log in
              </Link>
              <Link href="/privacy" className={footerLink}>
                Privacy
              </Link>
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}

const footerLink = `rounded-sm underline decoration-paper/50 decoration-2 underline-offset-4 transition-colors hover:decoration-paper hover:bg-paper/15 active:bg-paper/30 ${focusRing}`;
