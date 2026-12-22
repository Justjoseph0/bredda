import Link from "next/link";
import { ArrowLeft } from "./Icons";
import { card } from "./styles";

// The grey "loading" version of each screen, in the same layout as the real one. Each page uses
// it while its data loads, and the app shows it the moment a link is tapped (see NavPending), so
// the screen changes at once, even on a slow network. It holds no data at all, so it can never
// show old jobs or another farmer's animals.

const bar = "block animate-pulse rounded-full bg-stone-200";
const block = "block animate-pulse rounded-3xl bg-stone-200";

function Status({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Today: the date line, the heading and the first job card. */
export function TodaySkeleton() {
  return (
    <Status label="Loading today’s jobs…">
      <span aria-hidden className={`${bar} h-5 w-44`} />
      <h1 className="mb-5 text-4xl font-extrabold tracking-tight">Today</h1>
      <span aria-hidden className={`${block} h-64`} />
    </Status>
  );
}

/** My animals: a group heading and rows like the real list. */
export function AnimalListSkeleton() {
  return (
    <Status label="Loading your animals…">
      <div aria-hidden>
        <span className={`${bar} mb-2 h-6 w-28`} />
        <ul className="divide-y-2 divide-line border-y-2 border-line">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="flex min-h-[4.5rem] items-center gap-3 py-2.5">
              <span className="flex-1 space-y-2">
                <span className={`${bar} h-5 w-2/5`} />
                <span className={`${bar} h-4 w-3/5 bg-stone-100`} />
              </span>
              <span className={`${bar} h-8 w-20`} />
            </li>
          ))}
        </ul>
      </div>
    </Status>
  );
}

export function AnimalsLoading() {
  return (
    <>
      <h1 className="mb-4 text-4xl font-extrabold tracking-tight">My animals</h1>
      <AnimalListSkeleton />
    </>
  );
}

/** An animal: picture, name, status panel and her jobs. */
export function AnimalSkeleton() {
  return (
    <Status label="Loading…">
      <div aria-hidden className="space-y-9">
        <div className="flex items-start gap-4">
          <span className="block h-16 w-16 shrink-0 animate-pulse rounded-2xl bg-stone-200" />
          <span className="flex-1 space-y-3 pt-1">
            <span className={`${bar} h-9 w-3/5`} />
            <span className={`${bar} h-5 w-2/5`} />
            <span className={`${bar} h-5 w-4/5 bg-stone-100`} />
            <span className="block h-12 w-40 rounded-xl border-2 border-stone-200" />
          </span>
        </div>
        <span className={`${block} h-36`} />
        <div>
          <span className={`${bar} mb-3 h-7 w-28`} />
          <span className={`${block} h-20 rounded-2xl bg-stone-100`} />
        </div>
      </div>
    </Status>
  );
}

/** The link back to the list, as on an animal's page. */
export function BackToAnimals({ children }: { children?: React.ReactNode }) {
  return (
    <Link
      href="/animals"
      className="-ml-2 mb-3 inline-flex h-12 items-center gap-2 rounded-xl px-2 text-lg font-bold text-brand-800 active:bg-brand-50"
    >
      <ArrowLeft />
      My animals
      {children}
    </Link>
  );
}

export function AnimalLoading() {
  return (
    <>
      <BackToAnimals />
      <AnimalSkeleton />
    </>
  );
}

/** Settings: the Reminders and Account sections. */
export function SettingsSkeleton() {
  return (
    <Status label="Loading your settings…">
      <div aria-hidden className="space-y-8">
        <section>
          <h2 className="mb-3 text-xl font-extrabold tracking-tight">Reminders</h2>
          <span className={`${block} mb-3 h-24`} />
          <span className={`${bar} h-5 w-4/5 bg-stone-100`} />
        </section>
        <section>
          <h2 className="mb-3 text-xl font-extrabold tracking-tight">Account</h2>
          <div className={`${card} space-y-4 p-5`}>
            <span className={`${bar} h-4 w-32 bg-stone-100`} />
            <span className={`${bar} h-7 w-44`} />
            <span className="block h-14 rounded-2xl border-2 border-stone-200" />
          </div>
        </section>
      </div>
    </Status>
  );
}

export function SettingsLoading() {
  return (
    <>
      <h1 className="mb-5 text-3xl font-extrabold tracking-tight">Settings</h1>
      <SettingsSkeleton />
    </>
  );
}

/** The grey version of the screen at this address, or null when there is none. */
export function loadingScreen(pathname: string): React.ReactNode | null {
  if (pathname === "/today") return <TodaySkeleton />;
  if (pathname === "/animals") return <AnimalsLoading />;
  if (pathname === "/settings") return <SettingsLoading />;
  if (/^\/animals\/[^/]+$/.test(pathname) && pathname !== "/animals/new") return <AnimalLoading />;
  return null;
}
