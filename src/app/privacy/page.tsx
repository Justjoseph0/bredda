import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Logo } from "@/components/Logo";
import { textLink } from "@/components/styles";
import { supportWhatsAppLink, termiiReady } from "@/lib/verification";

// What Bredda stores and who handles it. Keep this true: change it with the code. Checked against
// the code on 23 Dec 2026 (prisma/schema.prisma, src/lib/*, vercel.json).

export const metadata = { title: "Privacy · Bredda" };

/** Who runs Bredda: the person or business responsible for it. */
const RUN_BY = "Wurld";

const h2 = "mt-8 mb-3 text-xl font-extrabold tracking-tight";
const list = "list-disc space-y-2 pl-6 text-lg leading-snug";

export default function PrivacyPage() {
  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-4 pb-16 pt-3">
      <header className="mb-6 flex h-14 items-center">
        <Link href="/" aria-label="Bredda home" className="-ml-1 rounded-xl p-1">
          <Logo />
        </Link>
      </header>
      <main>
        <Suspense fallback={null}>
          <PrivacyText />
        </Suspense>
      </main>
    </div>
  );
}

/** Reads the settings when the page is opened: reminder texts are only mentioned while they are on. */
async function PrivacyText() {
  await connection();
  const texts = termiiReady();
  const whatsapp = supportWhatsAppLink("Hello, I have a question about my Bredda information.");
  return (
    <>
      <h1 className="text-3xl font-extrabold tracking-tight">Privacy</h1>
      <p className="mt-1 text-lg text-muted">Last updated 28 December 2026</p>
      <p className="mt-4 text-lg leading-snug">
        This page says what Bredda keeps about you, why, for how long, and which companies handle it.
      </p>

      <h2 className={h2}>Who runs Bredda</h2>
      <p className="text-lg leading-snug">
        Bredda is run by <strong>{RUN_BY}</strong>.
      </p>

      <h2 className={h2}>What Bredda keeps</h2>
      <ul className={list}>
        <li>Your phone number, if you use one to log in.</li>
        <li>Your PIN, scrambled before it is saved.</li>
        <li>
          If you use Google: your Google account&rsquo;s ID and email address. Bredda does not get your name, photo,
          contacts or Google password.
        </li>
        <li>
          Your name and state, only if you give them (&ldquo;About you&rdquo;). You can change or remove them in
          Settings.
        </li>
        <li>Your animals, their breeding records and the reminders made from them.</li>
        <li>
          The days you open Bredda (the date, and the time of your first visit that day), to count how many farmers
          use Bredda. Kept while you have an account.
        </li>
        <li>
          Messages Bredda sends you, and whether you read them in Bredda or tapped the notification on your
          phone, so Bredda knows if messages reach farmers.
        </li>
        <li>
          If you put a birth date in your phone calendar: which dates you added, so Bredda can tell you
          when they change. Your calendar itself stays on your phone; Bredda cannot see or change it.
        </li>
        <li>
          For phone reminders: the address your phone&rsquo;s notification service gives Bredda, and your
          phone&rsquo;s browser name, for each phone that gets them. And a record of each reminder sent: its
          words, when it was sent to each phone and when that phone showed it, kept for 60 days.
        </li>
        <li>
          {texts
            ? "A record of each text Bredda sends you (the number, the message and whether it was sent) and of each SMS code asked for, kept for 90 days. "
            : "A record of each SMS code asked for (the number and whether it was sent), kept for 90 days. "}
          Bredda never saves the codes themselves.
        </li>
        <li>
          That you are logged in: a random key, kept in a cookie on your phone, for a year after your last visit.
          And a second cookie that says you already opened Bredda today, so a visit is counted once a day.
        </li>
        <li>If Bredda ever blocks your account: when, and the reason.</li>
      </ul>

      <h2 className={h2}>Kept for a short time, to stop abuse</h2>
      <ul className={list}>
        <li>
          Counts of tries for each phone number, each network address (IP) and each phone (a random marker in a
          cookie). They stop people guessing PINs or asking for too many codes, and are deleted after 2 days.
        </li>
        <li>Code requests: deleted after 2 days. A Google sign-in in progress: deleted after 1 hour.</li>
      </ul>

      <h2 className={h2}>Who handles it</h2>
      <ul className={list}>
        <li>
          <strong>Vercel</strong> runs the Bredda website, on servers in Frankfurt, Germany. Like any website host,
          it sees your network address when you open Bredda.
        </li>
        <li>
          <strong>Neon</strong> stores Bredda&rsquo;s database, on Amazon Web Services servers in Frankfurt,
          Germany.
        </li>
        <li>
          <strong>Message Central</strong> (VerifyNow) sends the SMS codes for sign-up, Forgot PIN and adding a phone
          number. It gets your phone number.
        </li>
        {texts && (
          <li>
            <strong>Termii</strong> sends reminder texts. It gets your phone number and the text, which names your
            animals.
          </li>
        )}
        <li>
          <strong>Google</strong>, only if you use &ldquo;Continue with Google&rdquo;. Google tells Bredda your
          account&rsquo;s ID and email.
        </li>
        <li>
          Your phone&rsquo;s notification service delivers phone reminders: <strong>Google</strong> (Android and
          Chrome), <strong>Apple</strong> (iPhone), <strong>Mozilla</strong> (Firefox) or <strong>Microsoft</strong>{" "}
          (Edge on Windows). Each reminder is locked so only your phone can read it.
        </li>
        <li>
          <strong>WhatsApp</strong> (Meta), only if you tap a WhatsApp button to message us.
        </li>
      </ul>

      <h2 className={h2}>Who at Bredda can see it</h2>
      <p className="text-lg leading-snug">
        Bredda staff can open your account to help you, for example when you message us: your animals, their records
        and reminders, your phones (by browser name), your logins, and the messages Bredda sent you. Staff never see
        your PIN or any code. They can unlock your PIN after too many tries, log your phones out, block an account that
        is misused, and delete your account when you ask. Staff can send messages to farmers, never between 9pm and
        7am. Each time staff open your account or do something to it, it is written in a record nobody can change or
        delete.
      </p>

      <h2 className={h2}>What Bredda does not do</h2>
      <ul className={list}>
        <li>No adverts, and no tracking or analytics tools.</li>
        <li>Bredda does not sell your information or share it for marketing.</li>
      </ul>

      <h2 className={h2}>On your phone</h2>
      <p className="text-lg leading-snug">
        Besides the cookies above, Bredda keeps a few choices on your phone, for example whether you have seen the
        guide to installing it. They stay on your phone.
      </p>

      <h2 className={h2}>Your choices</h2>
      <ul className={list}>
        <li>{texts ? "Turn reminder texts, phone reminders and the birth alarm on or off in Settings." : "Turn phone reminders and the birth alarm on or off in Settings."}</li>
        <li>Remove Google in Settings, if you also log in with a phone number.</li>
        <li>
          To get a copy of your information, or to delete your account and everything in it, message us on WhatsApp.
        </li>
      </ul>

      {whatsapp && (
        <p className="mt-8 text-lg">
          Questions?{" "}
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={textLink}>
            Message us on WhatsApp
          </a>
        </p>
      )}
    </>
  );
}
