import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel, Tag, lagosTime, seenText, shortDay } from "@/components/admin/ui";
import { dangerButton, primaryButton, secondaryButton, textInput } from "@/components/styles";
import { prisma } from "@/lib/db";
import { deletionCounts } from "@/lib/account-delete";
import { NOTE_MAX, farmerDetail } from "@/lib/admin/farmers";
import { countedFrom } from "@/lib/admin/periods";
import { audit, reauthHref, requireStaff, type CurrentStaff } from "@/lib/admin/staff";
import { SEX_LABELS, TYPE_LABELS } from "@/lib/animals";
import { formatNigerianPhone } from "@/lib/phone";
import { animalName } from "@/lib/push-messages";
import { reminderLabel } from "@/lib/reminders";
import { blockFarmer, deleteFarmer, logOutPhones, unblockFarmer, unlockPin } from "../actions";

// One farmer: who they are, what to help with, and what Bredda holds for them. Opening it is
// written to the History. Never a PIN, a code, a key or a push address.

type Detail = NonNullable<Awaited<ReturnType<typeof farmerDetail>>>;
type Confirm = "unlock" | "logout" | "block" | "unblock" | "delete";
const CONFIRMS: Confirm[] = ["unlock", "logout", "block", "unblock", "delete"];

const DONE: Record<string, string> = {
  unlocked: "Unlocked. They can try their PIN again now, or use “Forgot PIN”.",
  "logged-out": "Logged out on every phone.",
  blocked: "Blocked. They are logged out everywhere and cannot log in.",
  unblocked: "Unblocked. They can log in again.",
};
const ERRORS: Record<string, string> = {
  reason: "Please write why (a few words).",
  asked: "Please write how they asked (a few words).",
  typed: "Type DELETE in capital letters to delete the account.",
  "sign-in": "Please sign in again with Google first. It has to be within the last 5 minutes.",
  "owner-only": "Only an owner can delete an account. Nothing was deleted.",
};

export default function FarmerPage({ params, searchParams }: PageProps<"/admin/farmers/[id]">) {
  return (
    <>
      <Link href="/admin/farmers" className="mb-4 inline-flex h-12 items-center text-lg font-bold text-brand-800">
        ← Farmers
      </Link>
      <Suspense fallback={<Panel>Loading…</Panel>}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Content({ params, searchParams }: Pick<PageProps<"/admin/farmers/[id]">, "params" | "searchParams">) {
  const staff = await requireStaff({ path: "/admin/farmers" });
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const d = await farmerDetail(id);
  if (!d) notFound();
  const confirm = CONFIRMS.includes(one("confirm") as Confirm) ? (one("confirm") as Confirm) : null;
  const done = DONE[one("done")];
  const error = ERRORS[one("error")];
  // Each opening is in the History; coming back after an action or a confirm step is not a new one.
  if (!confirm && !done && !error && !one("from")) await audit(staff, "viewed_farmer", { farmerId: d.user.id, farmerLabel: d.label });
  const firstVisit = await prisma.farmerDay.findFirst({ orderBy: { firstAt: "asc" }, select: { firstAt: true } });
  const since = countedFrom(firstVisit?.firstAt ?? null)?.since ?? null;
  const u = d.user;

  return (
    <div className="space-y-5">
      {done && (
        <p role="status" className="rounded-2xl border-2 border-brand-200 bg-brand-50 p-4 text-lg font-medium">
          {done}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-2xl border-2 border-red-200 bg-red-50 p-4 text-lg font-medium text-red-900">
          {error}
        </p>
      )}

      <Panel>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className={`break-words text-3xl font-extrabold tracking-tight lg:text-4xl ${u.name ? "text-ink" : "text-muted"}`}>{u.name ?? "No name"}</h1>
          {u.blockedAt && <Tag tone="red">Blocked</Tag>}
          {d.locked && <Tag tone="amber">PIN locked</Tag>}
          {d.test && <Tag tone="plain">Test account</Tag>}
        </div>
        <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <Fact label="Phone">{u.phone ? formatNigerianPhone(u.phone) : "None"}</Fact>
          <Fact label="Google">{u.googleEmail ?? "Not added"}</Fact>
          <Fact label="State">{u.state ?? "Not given"}</Fact>
          <Fact label="Joined">{lagosTime(u.createdAt)}</Fact>
          <Fact label="Last seen">{seenText(d.lastSeen, d.today, since)}</Fact>
          <Fact label="SMS reminders">{u.phone ? (u.reminderSmsEnabled ? "On" : "Off") : "No phone number"}</Fact>
          {u.blockedAt && (
            <Fact label="Blocked" wide>
              {lagosTime(u.blockedAt)} · {u.blockedReason}
            </Fact>
          )}
          {d.pinTrouble && (
            <Fact label="PIN" wide>
              {d.locked ? `Locked until ${lagosTime(u.lockedUntil!)} after too many wrong PINs` : "Wrong PINs tried recently"}
            </Fact>
          )}
        </dl>
      </Panel>

      {confirm ? <ConfirmPanel confirm={confirm} d={d} staff={staff} /> : <Actions d={d} staff={staff} />}

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title={`Animals (${d.animals.length})`} label="Animals" empty="No animals yet.">
          {d.animals.map((a) => (
            <Row key={a.id} main={animalName(a)} side={`added ${shortDay(a.createdAt.toISOString().slice(0, 10), true)}`}>
              {TYPE_LABELS[a.type].one} · {SEX_LABELS[a.sex]}
            </Row>
          ))}
        </Section>

        <Section title={`Jobs waiting (${d.jobs.length}) · ${d.doneJobs} done`} label="Jobs" empty="No jobs waiting.">
          {d.jobs.map((j) => (
            <Row
              key={j.id}
              main={reminderLabel(j.type, j.dueDate.toISOString().slice(0, 10), j.animal.type, d.today)}
              side={
                j.late ? (
                  <span className="font-bold text-red-800">Late since {shortDay(j.on)}</span>
                ) : j.snoozed ? (
                  `Asks again ${shortDay(j.snoozedUntil!.toISOString().slice(0, 10))}`
                ) : j.on === d.today ? (
                  "Due today"
                ) : (
                  `Due ${shortDay(j.on)}`
                )
              }
            >
              {animalName(j.animal)}
            </Row>
          ))}
        </Section>

        <Section title={`Phones for reminders (${d.phones.length})`} label="Phones" empty="No phone has reminders on.">
          {d.phones.map((p) => (
            <Row key={p.id} main={p.device} side={p.failures ? <span className="font-bold text-red-800">{p.failures} failed in a row</span> : null}>
              Added {lagosTime(p.createdAt)}
              <br />
              Last sent {p.lastSentAt ? lagosTime(p.lastSentAt) : "never"} · last shown {p.lastShown ? lagosTime(p.lastShown) : "never"}
            </Row>
          ))}
        </Section>

        <Section title={`Logged in on (${d.logins.length})`} label="Logins" empty="Not logged in anywhere.">
          {d.logins.map((l) => (
            <Row key={l.id} main={`Since ${lagosTime(l.createdAt)}`} side={l._count.pushPhones ? `${l._count.pushPhones} with reminders` : null}>
              Ends {lagosTime(l.expiresAt)} unless they use Bredda
            </Row>
          ))}
        </Section>

        <Section title="Phone messages (latest 30)" label="Phone messages" empty="No phone messages sent.">
          {d.deliveries.map((m) => (
            <Row
              key={m.id}
              main={m.kind === "MORNING" ? "7am reminder" : m.kind === "EVENING" ? "6pm reminder" : "Test message"}
              side={
                m.shownAt ? (
                  `Shown ${lagosTime(m.shownAt)}`
                ) : m.result === "FAILED" || m.result === "GONE" ? (
                  <span className="font-bold text-red-800">{m.result === "GONE" ? "Phone gone" : "Failed"}</span>
                ) : (
                  "Not shown"
                )
              }
            >
              Sent {lagosTime(m.sentAt)}
            </Row>
          ))}
        </Section>

        <Section title="SMS (latest 30)" label="SMS" empty="No SMS sent.">
          {d.sms.map((m) => (
            <Row key={m.id} main={SMS_PURPOSE[m.purpose] ?? m.purpose} side={m.status === "FAILED" ? <span className="font-bold text-red-800">Failed</span> : m.status === "SENT" ? "Sent" : "Not sent"}>
              {lagosTime(m.createdAt)}
            </Row>
          ))}
        </Section>
      </div>
      <p className="text-base text-muted">PINs, codes and the text of SMS are never shown here.</p>
    </div>
  );
}

const SMS_PURPOSE: Record<string, string> = {
  REMINDERS: "Reminder text",
  PIN_RESET: "Forgot PIN code",
  SIGNUP: "Sign-up code",
  ADD_PHONE: "Add phone number code",
};

function Fact({ label, wide = false, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2 lg:col-span-3" : ""}`}>
      <dt className="text-base font-bold text-muted">{label}</dt>
      <dd className="break-words text-lg text-ink">{children}</dd>
    </div>
  );
}

function Section({ title, label, empty, children }: { title: string; label: string; empty: string; children: React.ReactNode[] }) {
  return (
    <Panel className="!p-0">
      <h2 className="px-4 pt-4 text-xl font-extrabold text-ink lg:px-6 lg:pt-5">{title}</h2>
      {children.length ? (
        <ul aria-label={label} className="mt-2 divide-y divide-line">
          {children}
        </ul>
      ) : (
        <p className="px-4 pb-5 pt-2 text-lg text-muted lg:px-6">{empty}</p>
      )}
    </Panel>
  );
}

function Row({ main, side, children }: { main: React.ReactNode; side?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3 lg:px-6">
      <div className="min-w-0">
        <p className="break-words text-lg font-bold text-ink">{main}</p>
        {children && <p className="text-base text-muted">{children}</p>}
      </div>
      {side && <p className="text-base text-ink">{side}</p>}
    </li>
  );
}

const confirmHref = (id: string, c: Confirm) => `/admin/farmers/${id}?confirm=${c}`;

function Actions({ d, staff }: { d: Detail; staff: CurrentStaff }) {
  const id = d.user.id;
  const n = d.logins.length;
  return (
    <Panel>
      <h2 className="text-xl font-extrabold text-ink">Help this farmer</h2>
      <p className="mt-1 text-base text-muted">Each one says what will happen before anything changes.</p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap [&>a]:sm:w-auto [&>a]:whitespace-nowrap">
        {!d.user.blockedAt && (
          <Link href={`/admin/messages?to=${encodeURIComponent(id)}`} className={secondaryButton}>
            Send a message
          </Link>
        )}
        {d.pinTrouble && (
          <Link href={confirmHref(id, "unlock")} className={secondaryButton}>
            Unlock PIN
          </Link>
        )}
        {n > 0 ? (
          <Link href={confirmHref(id, "logout")} className={secondaryButton}>
            Log out phones ({n})
          </Link>
        ) : (
          <p className="self-center text-base text-muted">Not logged in anywhere.</p>
        )}
        {d.user.blockedAt ? (
          <Link href={confirmHref(id, "unblock")} className={secondaryButton}>
            Unblock
          </Link>
        ) : (
          <Link href={confirmHref(id, "block")} className={secondaryButton}>
            Block
          </Link>
        )}
        {staff.role === "OWNER" ? (
          <Link href={confirmHref(id, "delete")} className={`${secondaryButton} !border-red-700 !text-red-800`}>
            Delete account
          </Link>
        ) : (
          <p className="self-center text-base text-muted">Only an owner can delete an account.</p>
        )}
      </div>
    </Panel>
  );
}

async function ConfirmPanel({ confirm, d, staff }: { confirm: Confirm; d: Detail; staff: CurrentStaff }) {
  const id = d.user.id;
  const n = d.logins.length;
  const phones = d.phones.length;
  const logins = `${n} ${n === 1 ? "login" : "logins"}`;
  const cancel = (
    <Link href={`/admin/farmers/${id}?from=confirm`} className={`${secondaryButton} sm:w-auto`}>
      Cancel
    </Link>
  );
  const hidden = <input type="hidden" name="farmerId" value={id} />;

  if (confirm === "unlock") {
    return (
      <Confirming title="Unlock their PIN?" points={[
        "Clears the lock after too many wrong PINs, and the wrong tries counted for their number.",
        "They can try their PIN again at once. If they forgot it, they choose a new one with “Forgot PIN” on the login page.",
        "Bredda never makes, shows or sends a PIN.",
      ]}>
        <form action={unlockPin} className="flex flex-col gap-3 sm:flex-row">
          {hidden}
          <button type="submit" className={`${primaryButton} sm:w-auto`}>Unlock PIN</button>
          {cancel}
        </form>
      </Confirming>
    );
  }
  if (confirm === "logout") {
    return (
      <Confirming title="Log out every phone?" points={[
        `Ends all ${logins}. Each phone or computer goes back to the login page next time it is opened.`,
        phones
          ? `Reminders stop on the ${phones} ${phones === 1 ? "phone" : "phones"} that had them, until they log in again and turn them on.`
          : "No phone has reminders on, so no reminders stop.",
        "Their animals, records and settings stay. They log in again with their PIN or Google.",
      ]}>
        <form action={logOutPhones} className="flex flex-col gap-3 sm:flex-row">
          {hidden}
          <button type="submit" className={`${primaryButton} sm:w-auto`}>Log out {logins}</button>
          {cancel}
        </form>
      </Confirming>
    );
  }
  if (confirm === "block") {
    return (
      <Confirming title="Block this farmer?" points={[
        `Logs them out everywhere at once (${logins}).`,
        "They cannot log in again: not with their PIN, “Forgot PIN” or Google. No reminders by phone or SMS.",
        "When they try, Bredda says the account is blocked and to contact Bredda.",
        "Their animals and records are kept. You can unblock at any time.",
      ]}>
        <form action={blockFarmer} className="space-y-4">
          {hidden}
          <label className="block">
            <span className="mb-1 block text-lg font-bold">Why? (only staff see this)</span>
            <textarea name="reason" required minLength={3} maxLength={NOTE_MAX} rows={3} className={`${textInput} h-auto py-3 text-lg`} />
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="submit" className={`${dangerButton} sm:w-auto`}>Block</button>
            {cancel}
          </div>
        </form>
      </Confirming>
    );
  }
  if (confirm === "unblock") {
    return (
      <Confirming title="Unblock this farmer?" points={[
        "They can log in again with their PIN, “Forgot PIN” or Google.",
        "Blocking logged them out, so they need to log in, and turn phone reminders on again in Settings.",
        d.user.reminderSmsEnabled && d.user.phone ? "SMS reminders start again (they had them on)." : "SMS reminders stay off.",
      ]}>
        <form action={unblockFarmer} className="flex flex-col gap-3 sm:flex-row">
          {hidden}
          <button type="submit" className={`${primaryButton} sm:w-auto`}>Unblock</button>
          {cancel}
        </form>
      </Confirming>
    );
  }

  // Delete: owners only, after signing in again.
  if (staff.role !== "OWNER") {
    return (
      <Confirming title="Delete this account?" points={["Only an owner can delete an account."]}>
        {cancel}
      </Confirming>
    );
  }
  const c = await deletionCounts(prisma, { userId: id, phone: d.user.phone });
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const points = [
    `Deletes the account and everything in it: ${count(c.animals, "animal")}, ${count(c.breedingRecords, "breeding record")}, ${count(c.reminders, "job")}, ${count(c.logins, "login")} and ${count(c.phonesForReminders, "phone")} for reminders.`,
    `Also deletes ${count(c.smsRecords, "SMS record")} and ${count(c.codeRequests, "code")} saved for their number.`,
    "This cannot be undone. The History keeps one line saying it was deleted, with the masked number only.",
    "Only when the farmer asked for it.",
  ];
  if (!staff.freshSignIn) {
    return (
      <Confirming title="Delete this account?" points={[...points, "For safety, sign in again with Google first."]}>
        <div className="flex flex-col gap-3 sm:flex-row">
          <a href={reauthHref(confirmHref(id, "delete"))} className={`${primaryButton} sm:w-auto`}>
            Sign in again with Google
          </a>
          {cancel}
        </div>
      </Confirming>
    );
  }
  return (
    <Confirming title="Delete this account?" points={points}>
      <form action={deleteFarmer} className="space-y-4">
        {hidden}
        <label className="block">
          <span className="mb-1 block text-lg font-bold">How did they ask? (for example: WhatsApp message on 3 Jan)</span>
          <input name="asked" required minLength={3} maxLength={NOTE_MAX} className={textInput} />
        </label>
        <label className="block">
          <span className="mb-1 block text-lg font-bold">Type DELETE to confirm</span>
          <input name="typed" required autoComplete="off" autoCapitalize="characters" className={textInput} />
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button type="submit" className={`${dangerButton} sm:w-auto`}>Delete for ever</button>
          {cancel}
        </div>
      </form>
    </Confirming>
  );
}

function Confirming({ title, points, children }: { title: string; points: string[]; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-3xl border-2 border-brand-800 bg-white p-4 shadow-card lg:p-6">
      <h2 className="text-2xl font-extrabold text-ink">{title}</h2>
      <p className="mt-2 text-lg font-bold text-ink">What will happen:</p>
      <ul className="mt-1 list-disc space-y-1 pl-6 text-lg text-ink">
        {points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <div className="mt-5">{children}</div>
    </section>
  );
}
