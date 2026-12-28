"use client";

// The message form: who gets it (live counts), what it says, which page it opens, when it goes
// out, with a live phone preview; "Send to me first"; then "Check and send" with the numbers and
// SEND to type. The server checks every rule again (src/app/admin/messages/actions.ts).
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { countFor, findFarmers, sendTest, sendToFarmers, type Counts } from "@/app/admin/messages/actions";

export const TITLE_MAX = 40;
export const TEXT_MAX = 140;

type Option = { value: string; label: string };
type To = "one" | "group" | "everyone";
type Timing = "NOW" | "MORNING" | "EVENING";

const field = "h-12 w-full rounded-2xl border-2 border-line bg-white px-3 text-lg text-ink focus:border-brand-700 focus:outline-none focus:ring-4 focus:ring-brand-100";
const label = "mb-1.5 block text-base font-bold text-ink";
const n = (v: number) => v.toLocaleString("en-NG");
const plural = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v === 1 ? one : many}`;

export function MessageComposer({
  pages,
  types,
  states,
  when,
  canEveryone,
  hasOwnAccount,
  quietNow,
  start,
}: {
  pages: Option[];
  types: Option[];
  states: string[];
  /** What "with the 7am / 6pm reminders" means right now: "Tomorrow, 7am" etc. */
  when: Record<"MORNING" | "EVENING", string>;
  canEveryone: boolean;
  hasOwnAccount: boolean;
  quietNow: boolean;
  /** Opened from a farmer's page: that farmer. */
  start?: { id: string; label: string };
}) {
  const router = useRouter();
  const [to, setTo] = useState<To>(start ? "one" : "group");
  const [one, setOne] = useState<{ id: string; label: string } | null>(start ?? null);
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<{ id: string; label: string }[]>([]);
  const [type, setType] = useState("");
  const [state, setState] = useState("");
  const [notActive, setNotActive] = useState(false);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [url, setUrl] = useState(pages[0].value);
  const [timing, setTiming] = useState<Timing>(quietNow ? "MORNING" : "NOW");
  const [counts, setCounts] = useState<Counts | null>(null);
  const [step, setStep] = useState<"edit" | "check">("edit");
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string; reauth?: string } | null>(null);
  const [tested, setTested] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const audience = useMemo(
    () => (to === "one" ? (one ? { to, userId: one.id } : null) : to === "group" ? { to, type, state, notActive } : { to }),
    [to, one, type, state, notActive],
  );
  const testKey = `${title}\n${text}\n${url}`;

  // The numbers for who gets it, as the choice changes.
  useEffect(() => {
    if (!audience) return;
    let live = true;
    const t = setTimeout(() => {
      countFor(audience).then((c) => live && setCounts(c), () => {});
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [audience]);

  // "One farmer": search as she types.
  useEffect(() => {
    if (to !== "one" || search.trim().length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      findFarmers(search).then((r) => live && setFound(r), () => {});
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [to, search]);

  const noFilter = to === "group" && !type && !state && !notActive;
  const ready = !!audience && !noFilter && title.trim().length > 0 && text.trim().length > 0 && (counts?.farmers ?? 0) > 0;
  // Who it is for, in words: "Goats · Ekiti", "Everyone", the farmer.
  const who =
    to === "everyone"
      ? "Everyone"
      : to === "one"
        ? (one?.label ?? "")
        : [types.find((t) => t.value === type)?.label, state === "none" ? "No state given" : state, notActive ? "Not active for 14 days" : ""].filter(Boolean).join(" · ");
  /** "1 phone gets", "3 phones get". */
  const gets = (v: number) => (v === 1 ? "gets" : "get");
  const whenText = timing === "NOW" ? "goes out now" : `goes out ${when[timing].toLowerCase()}`;

  function test() {
    setNote(null);
    startTransition(async () => {
      const r = await sendTest({ title, body: text, url });
      if (r.ok) {
        setTested(testKey);
        setNote({ tone: "ok", text: r.phonesSent ? `Sent to your phone (${plural(r.phonesSent, "phone")}). Check how it looks.` : "Sent inside Bredda to your own account. Your phone has no reminders on, so no notification." });
      } else setNote({ tone: "error", text: r.error });
      router.refresh();
    });
  }

  function send() {
    setNote(null);
    startTransition(async () => {
      const r = await sendToFarmers({ audience, title, body: text, url, timing, typed });
      if (r.ok) {
        setNote({ tone: "ok", text: r.status === "sent" ? `Sent: ${plural(r.farmers, "farmer")} ${r.farmers === 1 ? "sees" : "see"} it in Bredda, ${plural(r.phonesSent, "phone")} got it.` : `Scheduled: it ${whenText}.` });
        setStep("edit");
        setTyped("");
        setTitle("");
        setText("");
      } else setNote({ tone: "error", text: r.error, reauth: r.reauth });
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <form className="min-w-0 space-y-5 rounded-3xl bg-white p-5 shadow-card ring-1 ring-black/[0.03] lg:p-6" onSubmit={(e) => e.preventDefault()}>
          <Step n={1} title="Who gets it">
            <div role="radiogroup" aria-label="Who gets it" className="grid grid-cols-3 gap-1 rounded-2xl bg-cream p-1">
              {(
                [
                  ["one", "One farmer"],
                  ["group", "A group"],
                  ["everyone", "Everyone"],
                ] as const
              ).map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={to === v} disabled={step === "check"} onClick={() => setTo(v)} className={`h-11 rounded-xl text-base font-bold ${to === v ? "bg-brand-950 text-white" : "text-brand-800"}`}>
                  {l}
                </button>
              ))}
            </div>
            {to === "one" && (
              <div className="mt-3">
                {one ? (
                  <p className="flex items-center justify-between gap-3 rounded-2xl bg-cream p-3 text-lg font-bold text-ink">
                    {one.label}
                    <button type="button" disabled={step === "check"} onClick={() => setOne(null)} className="text-base font-bold text-brand-800 underline underline-offset-4">
                      Change
                    </button>
                  </p>
                ) : (
                  <>
                    <label htmlFor="m-farmer" className={label}>Farmer</label>
                    <input id="m-farmer" className={field} placeholder="Name, phone or email" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
                    {search.trim().length >= 2 && (
                      <ul aria-label="Farmers found" className="mt-2 divide-y divide-line rounded-2xl border-2 border-line bg-white">
                        {found.length === 0 ? (
                          <li className="p-3 text-base text-muted">No farmer found</li>
                        ) : (
                          found.map((f) => (
                            <li key={f.id}>
                              <button type="button" onClick={() => { setOne(f); setSearch(""); setFound([]); }} className="w-full p-3 text-left text-lg text-ink hover:bg-cream">
                                {f.label}
                              </button>
                            </li>
                          ))
                        )}
                      </ul>
                    )}
                  </>
                )}
              </div>
            )}
            {to === "group" && (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="m-type" className={label}>Animal</label>
                  <select id="m-type" className={field} value={type} disabled={step === "check"} onChange={(e) => setType(e.target.value)}>
                    <option value="">Any animal</option>
                    {types.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="m-state" className={label}>State</label>
                  <select id="m-state" className={field} value={state} disabled={step === "check"} onChange={(e) => setState(e.target.value)}>
                    <option value="">Any state</option>
                    {states.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                    <option value="none">No state given</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="m-active" className={label}>Show</label>
                  <select id="m-active" className={field} value={notActive ? "inactive" : ""} disabled={step === "check"} onChange={(e) => setNotActive(e.target.value === "inactive")}>
                    <option value="">Everyone in it</option>
                    <option value="inactive">Not active for 14 days</option>
                  </select>
                </div>
              </div>
            )}
            {to === "everyone" && (
              <p className="mt-3 rounded-2xl bg-accent-50 p-3 text-base text-accent-900 ring-1 ring-accent-200">
                {canEveryone
                  ? "Messages to everyone: at most one a day, and you sign in with Google again before it goes out."
                  : "Only the owner can message everyone."}
              </p>
            )}
            {noFilter && (
              <p className="mt-3 rounded-2xl bg-accent-50 p-3 text-base text-accent-900 ring-1 ring-accent-200">
                Choose at least one: an animal, a state or Not active. To reach every farmer, choose Everyone.
              </p>
            )}
            <p className="mt-3 text-lg text-ink" aria-live="polite" data-counts>
              {counts && audience ? (
                <>
                  <b className="font-extrabold">{plural(counts.farmers, "farmer")}</b>
                  <span className="text-muted"> {counts.farmers === 1 ? "sees" : "see"} it in Bredda · {plural(counts.phones, "phone")} on {plural(counts.farmersWithPhone, "farmer")} {gets(counts.phones)} a notification</span>
                </>
              ) : (
                <span className="text-muted">{to === "one" ? "Choose a farmer" : "Counting…"}</span>
              )}
            </p>
          </Step>

          <Step n={2} title="The message">
            <div className="space-y-3">
              <div>
                <label htmlFor="m-title" className={label}>
                  Title <Count n={title.length} max={TITLE_MAX} />
                </label>
                <input id="m-title" className={field} value={title} maxLength={TITLE_MAX} disabled={step === "check"} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div>
                <label htmlFor="m-text" className={label}>
                  Text <Count n={text.length} max={TEXT_MAX} />
                </label>
                <textarea id="m-text" rows={3} className={`${field} h-auto py-2`} value={text} maxLength={TEXT_MAX} disabled={step === "check"} onChange={(e) => setText(e.target.value)} />
              </div>
              <div className="sm:w-1/2">
                <label htmlFor="m-opens" className={label}>Tapping it opens</label>
                <select id="m-opens" className={field} value={url} disabled={step === "check"} onChange={(e) => setUrl(e.target.value)}>
                  {pages.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </Step>

          <Step n={3} title="When">
            <div role="radiogroup" aria-label="When" className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  ["NOW", "Send now", quietNow ? "Not between 9pm and 7am" : "Goes out straight away"],
                  ["MORNING", "With the 7am reminders", when.MORNING],
                  ["EVENING", "With the 6pm reminders", when.EVENING],
                ] as const
              ).map(([v, l, sub]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={timing === v}
                  disabled={step === "check" || (v === "NOW" && quietNow)}
                  onClick={() => setTiming(v)}
                  className={`rounded-2xl border-2 p-3 text-left disabled:opacity-50 ${timing === v ? "border-brand-800 bg-brand-50" : "border-line bg-white"}`}
                >
                  <span className="block text-base font-extrabold text-ink">{l}</span>
                  <span className="block text-sm text-muted">{sub}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-base text-muted">Nothing goes out between 9pm and 7am Lagos time.</p>
          </Step>

          {note && step === "edit" && <Note note={note} />}

          {step === "edit" && (
            <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
              <button type="button" disabled={pending || !title.trim() || !text.trim() || !hasOwnAccount} onClick={test} title={hasOwnAccount ? undefined : "Your own Bredda account is not set up for tests"} className="h-12 rounded-2xl border-2 border-line bg-white px-5 text-lg font-bold text-brand-800 active:bg-brand-50 disabled:opacity-50">
                {pending ? "Sending…" : "Send to me first"}
              </button>
              <button type="button" disabled={!ready || pending || (to === "everyone" && !canEveryone)} onClick={() => { setNote(null); setStep("check"); }} className="h-12 rounded-2xl bg-action px-6 text-lg font-bold text-paper active:bg-action-press disabled:opacity-50">
                Check and send
              </button>
            </div>
          )}
        </form>

        <PhonePreview title={title} text={text} opens={pages.find((p) => p.value === url)?.label ?? ""} />
      </div>

      {step === "check" && counts && (
        <section aria-labelledby="confirm-h" className="rounded-3xl border-l-8 border-red-800 bg-white p-5 shadow-card ring-1 ring-black/[0.03] lg:p-6">
          <h2 id="confirm-h" className="text-2xl font-extrabold text-ink">
            {plural(counts.farmers, "farmer")} will get “{title.trim()}”
          </h2>
          <ul className="mt-2 space-y-1 text-lg text-ink">
            <li>{who} · {whenText}</li>
            <li>
              {plural(counts.phones, "phone")} {gets(counts.phones)} a notification · {counts.farmers === 1 ? "the farmer sees it" : `all ${plural(counts.farmers, "farmer")} see it`} inside Bredda
            </li>
            <li className="text-muted">{tested === testKey ? "You sent this to yourself first." : "You have not sent this to yourself first."}</li>
          </ul>
          {note && <Note note={note} />}
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="sm:w-64">
              <label htmlFor="c-type" className={label}>Type SEND to send it</label>
              <input id="c-type" className={`${field} font-bold tracking-widest`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" placeholder="SEND" />
            </div>
            <button type="button" disabled={typed !== "SEND" || pending} onClick={send} className="h-12 rounded-2xl bg-red-800 px-6 text-lg font-bold text-white disabled:opacity-50">
              {pending ? "Sending…" : timing === "NOW" ? `Send to ${plural(counts.farmers, "farmer")}` : `Schedule for ${plural(counts.farmers, "farmer")}`}
            </button>
            <button type="button" disabled={pending} onClick={() => { setStep("edit"); setTyped(""); setNote(null); }} className="h-12 rounded-2xl px-4 text-lg font-bold text-muted underline underline-offset-4">
              Back
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function Note({ note }: { note: { tone: "ok" | "error"; text: string; reauth?: string } }) {
  return (
    <p role={note.tone === "error" ? "alert" : "status"} className={`mt-3 rounded-2xl p-3 text-lg font-bold ${note.tone === "error" ? "bg-red-50 text-red-900" : "bg-brand-50 text-brand-900"}`}>
      {note.text}
      {note.reauth && (
        <a href={note.reauth} className="ml-2 underline underline-offset-4">
          Sign in again
        </a>
      )}
    </p>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-3 flex items-center gap-3 text-xl font-extrabold text-ink">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-950 text-base text-white">{n}</span>
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

function Count({ n, max }: { n: number; max: number }) {
  return <span className={`float-right text-sm font-semibold ${n > max - 10 ? "text-red-800" : "text-muted"}`}>{n}/{max}</span>;
}

/** How it looks on a farmer's phone: the notification, and inside Bredda behind the bell. */
function PhonePreview({ title, text, opens }: { title: string; text: string; opens: string }) {
  return (
    <aside aria-label="Phone preview" className="xl:sticky xl:top-6 xl:self-start">
      <p className="mb-2 text-base font-bold text-muted">On a farmer’s phone</p>
      <div className="mx-auto w-[300px] rounded-[2.6rem] bg-ink p-3 shadow-xl">
        <div className="overflow-hidden rounded-[2rem] bg-[linear-gradient(160deg,#5a2315,#3a160b)] px-3 pt-4 pb-6">
          <p className="text-center text-5xl font-light text-white/90">7:02</p>
          <p className="mb-5 text-center text-sm text-white/70">Lock screen</p>
          <div className="rounded-2xl bg-white/95 p-3 shadow">
            <div className="flex items-center gap-2 text-xs text-muted">
              <LogoMark className="h-4 w-4" />
              <span className="font-bold">Bredda</span>
              <span className="ml-auto">now</span>
            </div>
            <p className="mt-1 text-base font-extrabold leading-snug text-ink">{title || "Title"}</p>
            <p className="text-sm leading-snug text-ink">{text || "Text"}</p>
          </div>
          <p className="mt-2 text-center text-xs text-white/70">Tapping it opens {opens}</p>
        </div>
      </div>
      <p className="mt-5 mb-2 text-base font-bold text-muted">Inside Bredda, behind the bell</p>
      <div className="rounded-3xl bg-cream p-4 ring-1 ring-line">
        <div className="rounded-2xl border-l-4 border-accent-400 bg-white p-3 shadow-card">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">From Bredda · new</p>
          <p className="text-lg font-extrabold text-ink">{title || "Title"}</p>
          <p className="text-base text-ink">{text || "Text"}</p>
        </div>
      </div>
    </aside>
  );
}
