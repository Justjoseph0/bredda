import { Suspense } from "react";
import { logout } from "@/app/actions/auth";
import { AppShell } from "@/components/AppNav";
import { SettingsSkeleton } from "@/components/PageLoading";
import { SunIcon } from "@/components/Icons";
import { InstallSettings } from "@/components/install/InstallSettings";
import { SubmitButton } from "@/components/LinkPending";
import { SmsToggle } from "@/components/SmsToggle";
import { PushSettings } from "@/components/push/PushSettings";
import { GoogleSettings } from "@/components/google/GoogleSettings";
import { TimeZoneNote } from "@/components/TimeZoneNote";
import { card, errorBox, secondaryButton } from "@/components/styles";
import { measure } from "@/lib/perf";
import { googleConfig } from "@/lib/google";
import { GOOGLE_ADDED, GOOGLE_ALREADY, GOOGLE_PROBLEMS } from "@/lib/google-messages";
import { formatNigerianPhone } from "@/lib/phone";
import { pushConfig } from "@/lib/push";
import { requireUser } from "@/lib/session";
import { termiiReady } from "@/lib/verification";

export const metadata = { title: "Settings · Bredda" };

export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <AppShell current="/settings">
      <main>
        <h1 className="mb-5 text-3xl font-extrabold tracking-tight">Settings</h1>
        <Suspense fallback={null}>
          <GoogleNotice searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={<SettingsSkeleton />}>
          <SettingsContent />
        </Suspense>
      </main>
    </AppShell>
  );
}

async function SettingsContentImpl() {
  const user = await requireUser();
  const phone = user.phone ? formatNigerianPhone(user.phone) : null;
  // Reminder texts need a phone number: farmers who use only Google do not get them.
  const sms = termiiReady() && phone !== null;
  const push = pushConfig() !== null;

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 text-xl font-extrabold tracking-tight">Reminders</h2>
        <TimeZoneNote className="mb-3" />
        {/* Phone reminders (web push), for this phone. Hidden until the server has its keys. */}
        {push && <PushSettings />}
        {/* No SMS can be sent until Termii is set up, so the switch is hidden. The farmer's
            saved choice (reminderSmsEnabled) is kept as it is and applies once it is. */}
        {sms && phone && (
          <div className={`${card} mb-3 p-4`}>
            <SmsToggle enabled={user.reminderSmsEnabled} phone={phone} />
          </div>
        )}
        <p className="flex gap-2 px-1 text-base text-muted">
          <SunIcon className="mt-0.5 h-5 w-5 shrink-0 text-accent-700" />
          {sms
            ? "Reminders always show on the Today screen, whether texts are on or off."
            : "Your reminders show on the Today screen each time you open Bredda."}
        </p>
      </section>

      <InstallSettings remindersOfferIt={push} />

      <section>
        <h2 className="mb-3 text-xl font-extrabold tracking-tight">Account</h2>
        <div className={`${card} space-y-4 p-5`}>
          {phone && (
            <div>
              <p className="text-sm font-bold uppercase tracking-wide text-muted">Phone number</p>
              <p className="text-xl font-bold">{phone}</p>
            </div>
          )}
          <GoogleSettings email={user.googleEmail} hasPhone={phone !== null} available={googleConfig() !== null} />
          <form action={logout}>
            <SubmitButton pendingLabel="Logging out…" className={secondaryButton}>
              Log out
            </SubmitButton>
          </form>
        </div>
      </section>
    </div>
  );
}

function SettingsContent() {
  return measure("page /settings", SettingsContentImpl, { page: true });
}

/** What happened when the farmer came back from adding Google (?google=...). */
async function GoogleNotice({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const key = (await searchParams).google;
  if (typeof key !== "string") return null;
  if (key === "added" || key === "already") {
    return (
      <p role="status" className="mb-5 rounded-2xl border-2 border-brand-200 bg-brand-50 p-4 text-lg font-medium">
        {key === "added" ? GOOGLE_ADDED : GOOGLE_ALREADY}
      </p>
    );
  }
  const message = GOOGLE_PROBLEMS[key];
  if (!message) return null;
  return (
    <p role="alert" className={`${errorBox} mb-5`}>
      {message}
    </p>
  );
}
