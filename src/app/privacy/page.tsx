import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Logo } from "@/components/Logo";
import { textLink } from "@/components/styles";
import { supportWhatsAppLink } from "@/lib/verification";

// What Bredda stores and who handles it. Keep this true: change it with the code. Checked against
// the code on 23 Dec 2026 (prisma/schema.prisma, src/lib/*, vercel.json).

export const metadata = { title: "Privacy · Bredda" };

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
        <h1 className="text-3xl font-extrabold tracking-tight">Privacy</h1>
        <p className="mt-1 text-lg text-muted">Last updated 23 December 2026</p>
        <p className="mt-4 text-lg leading-snug">
          This page says what Bredda keeps about you, why, for how long, and which companies handle it.
        </p>

        <h2 className={h2}>What Bredda keeps</h2>
        <ul className={list}>
          <li>Your phone number, if you use one to log in.</li>
          <li>Your PIN, scrambled so that nobody can read it, not even Bredda.</li>
          <li>
            If you use Google: your Google account&rsquo;s ID and email address. Bredda does not get your name, photo,
            contacts or Google password.
          </li>
          <li>Your animals, their breeding records and the reminders made from them.</li>
          <li>
            For phone reminders: the address your phone&rsquo;s notification service gives Bredda, and your
            phone&rsquo;s browser name, for each phone that gets them.
          </li>
          <li>
            A record of each text Bredda sends you (the number, the message and whether it was sent), and of each SMS
            code asked for. Bredda never sees the codes themselves.
          </li>
          <li>That you are logged in: a random key, kept in a cookie on your phone, for a year after your last visit.</li>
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
          <li>
            <strong>Termii</strong> sends reminder texts, when they are on. It gets your phone number and the text,
            which names your animals.
          </li>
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
          <li>Turn reminder texts and phone reminders on or off in Settings.</li>
          <li>Remove Google in Settings, if you also log in with a phone number.</li>
          <li>
            To get a copy of your information, or to delete your account and everything in it, message us on WhatsApp.
          </li>
        </ul>

        <Suspense fallback={null}>
          <Contact />
        </Suspense>
      </main>
    </div>
  );
}

async function Contact() {
  await connection();
  const whatsapp = supportWhatsAppLink("Hello, I have a question about my Bredda information.");
  if (!whatsapp) return null;
  return (
    <p className="mt-8 text-lg">
      Questions?{" "}
      <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={textLink}>
        Message us on WhatsApp
      </a>
    </p>
  );
}
