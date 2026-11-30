import Link from "next/link";
import { AnimalAvatar, AnimalIcon } from "@/components/AnimalIcon";
import { BellIcon, CalendarIcon, CheckIcon, PhoneIcon, SignalIcon } from "@/components/Icons";
import { Logo, LogoMark } from "@/components/Logo";
import { accentButton, card } from "@/components/styles";
import { ANIMAL_TYPES, TYPE_LABELS } from "@/lib/animals";
import { GESTATION_DAYS } from "@/lib/breeding";

// Logged-in visitors are sent straight to /today by proxy.ts.
// Everything here is text, CSS and inline SVG: no photos to download on a slow network.

const benefits = [
  {
    Icon: BellIcon,
    title: "SMS reminders",
    text: "A text every morning an animal needs you. Works on any phone, even without data.",
  },
  {
    Icon: CalendarIcon,
    title: "Due dates worked out",
    text: "Record a service and Bredda counts the days to birth, so you are ready when she is.",
  },
  {
    Icon: PhoneIcon,
    title: "Simple to use",
    text: "Big buttons and plain words. Log in with your phone number and a 4-number PIN.",
  },
  {
    Icon: SignalIcon,
    title: "Light on data",
    text: "Made for cheap phones and slow networks. Pages are small and quick to open.",
  },
] as const;

const steps = [
  { title: "Add your animals", text: "Name or tag, kind, male or female, and roughly how old." },
  { title: "Record what happens", text: "In heat, served, pregnant, gave birth: two taps each." },
  { title: "Get reminded", text: "See today’s jobs when you open Bredda, and by SMS." },
] as const;

const outlineLight =
  "flex h-14 w-full items-center justify-center rounded-2xl border-2 border-white/40 px-5 text-lg font-bold text-white active:bg-white/10";

export default function Home() {
  return (
    <main>
      {/* Hero */}
      <section className="relative overflow-hidden rounded-b-[2.5rem] bg-brand-900 text-white">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-700/60"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-32 -left-20 h-72 w-72 rounded-full bg-accent-400/15"
        />
        <div className="relative mx-auto max-w-5xl px-5 pb-12 pt-4 lg:grid lg:grid-cols-2 lg:items-center lg:gap-12 lg:pb-20">
          <header className="flex h-14 items-center justify-between lg:col-span-2">
            <span className="inline-flex items-center gap-2.5">
              <LogoMark className="h-9 w-9 rounded-xl ring-2 ring-white/20" />
              <span className="text-2xl font-extrabold tracking-tight">Bredda</span>
            </span>
            <Link
              href="/login"
              className="flex h-11 items-center rounded-full px-4 text-base font-bold text-white ring-2 ring-white/30 active:bg-white/10"
            >
              Log in
            </Link>
          </header>

          <div className="pt-8 lg:pt-4">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-bold text-accent-200">
              For livestock farmers in Nigeria
            </p>
            <h1 className="mt-4 text-[2.35rem] font-extrabold leading-[1.1] tracking-tight lg:text-6xl">
              Never miss a heat, a service or a <span className="text-accent-400">birth</span>.
            </h1>
            <p className="mt-4 text-lg text-brand-100 lg:text-xl">
              Bredda keeps your breeding records in your pocket and reminds you what to do each day.
            </p>
            <div className="mt-8 space-y-3 sm:flex sm:gap-3 sm:space-y-0">
              <Link href="/signup" className={accentButton}>
                Create account
              </Link>
              <Link href="/login" className={outlineLight}>
                Log in
              </Link>
            </div>
          </div>

          <TodayPreview />
        </div>
      </section>

      {/* Animals */}
      <section className="mx-auto max-w-5xl px-5 pt-10">
        <ul className="flex flex-wrap justify-center gap-3">
          {ANIMAL_TYPES.map((t) => (
            <li
              key={t}
              className={`${card} flex w-[calc((100%-1.5rem)/3)] flex-col items-center gap-2 px-2 py-4 text-center sm:w-[calc((100%-3rem)/5)]`}
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-800">
                <AnimalIcon type={t} className="h-8 w-8" />
              </span>
              <span className="text-lg font-extrabold">{TYPE_LABELS[t].many}</span>
              <span className="text-sm font-semibold text-muted">{GESTATION_DAYS[t]} days to birth</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Benefits */}
      <section className="mx-auto max-w-5xl px-5 pt-12">
        <h2 className="text-2xl font-extrabold tracking-tight lg:text-3xl">Why farmers use Bredda</h2>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {benefits.map(({ Icon, title, text }) => (
            <li key={title} className={`${card} flex gap-4 p-5`}>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-100 text-accent-900">
                <Icon className="h-6 w-6" />
              </span>
              <span>
                <span className="block text-lg font-extrabold">{title}</span>
                <span className="mt-1 block text-base text-muted">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-5xl px-5 pt-12">
        <h2 className="text-2xl font-extrabold tracking-tight lg:text-3xl">How it works</h2>
        <ol className="mt-5 space-y-5 sm:grid sm:grid-cols-3 sm:gap-4 sm:space-y-0">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-4 sm:flex-col sm:gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-800 text-lg font-extrabold text-white">
                {i + 1}
              </span>
              <span>
                <span className="block text-lg font-extrabold">{s.title}</span>
                <span className="mt-0.5 block text-base text-muted">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* Final call to action */}
      <section className="mx-auto max-w-5xl px-5 pb-10 pt-12">
        <div className="rounded-[2rem] bg-brand-800 px-6 py-8 text-center text-white">
          <h2 className="text-2xl font-extrabold tracking-tight">Start keeping better records today</h2>
          <p className="mt-2 text-lg text-brand-100">It takes one minute. All you need is your phone number.</p>
          <div className="mx-auto mt-6 max-w-sm space-y-3">
            <Link href="/signup" className={accentButton}>
              Create account
            </Link>
            <Link href="/login" className={outlineLight}>
              I already have an account
            </Link>
          </div>
        </div>
        <footer className="mt-8 flex flex-col items-center gap-2 text-center text-sm text-muted">
          <Logo />
          <p>Breeding records for farmers in Nigeria.</p>
        </footer>
      </section>
    </main>
  );
}

/** A small picture of the Today screen, built from HTML so it costs almost nothing to load. */
function TodayPreview() {
  return (
    <div aria-hidden className="mx-auto mt-10 max-w-sm lg:mt-0">
      <div className="rotate-[-1.5deg] rounded-[2rem] bg-cream p-4 text-ink shadow-lift ring-8 ring-white/10">
        <div className="flex items-baseline justify-between px-1">
          <p className="text-xl font-extrabold">Today</p>
          <p className="text-sm font-bold text-muted">2 jobs to do</p>
        </div>
        <div className="mt-3 space-y-3">
          <div className={`${card} flex items-center gap-3 p-3`}>
            <AnimalAvatar type="PIG" size="sm" />
            <div className="min-w-0 flex-1">
              <p className="font-extrabold">Mama Pig</p>
              <p className="text-sm font-semibold text-muted">Check for heat · today</p>
            </div>
            <span className="rounded-xl bg-brand-800 px-3 py-2 text-sm font-bold text-white">Done</span>
          </div>
          <div className={`${card} flex items-center gap-3 p-3`}>
            <AnimalAvatar type="GOAT" size="sm" />
            <div className="min-w-0 flex-1">
              <p className="font-extrabold">Nanny</p>
              <p className="text-sm font-semibold text-muted">Get ready for birth</p>
            </div>
            <span className="rounded-full bg-accent-100 px-2.5 py-1 text-xs font-bold text-accent-900 ring-1 ring-accent-300">
              Due soon
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-2xl bg-brand-50 px-3 py-2.5 text-sm font-bold text-brand-900">
            <CheckIcon className="h-4 w-4" />
            Morning SMS sent
          </div>
        </div>
      </div>
    </div>
  );
}
