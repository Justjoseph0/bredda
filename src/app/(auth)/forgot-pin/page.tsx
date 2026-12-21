import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ForgotPinForm } from "@/components/ForgotPinForm";
import { card, primaryButton, textLink } from "@/components/styles";
import { supportWhatsAppLink, termiiReady } from "@/lib/verification";

export const metadata = { title: "Forgot PIN · Bredda" };

export default function ForgotPinPage() {
  return (
    <main>
      <h1 className="mb-1 text-3xl font-extrabold tracking-tight">Forgot your PIN?</h1>
      <Suspense fallback={<div className={`${card} mt-5 h-72`} aria-busy="true" />}>
        <ForgotPin />
      </Suspense>
    </main>
  );
}

async function ForgotPin() {
  // Read the settings when the page is opened, not when the app is built.
  await connection();
  if (termiiReady()) return <ForgotPinForm />;

  const whatsapp = supportWhatsAppLink();
  return (
    <div className={`${card} mt-5 space-y-6 p-5`}>
      <p className="text-xl font-bold">
        Resetting your PIN by SMS is not available yet.{whatsapp && " Message us on WhatsApp."}
      </p>
      {whatsapp && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={primaryButton}>
          <WhatsAppIcon />
          Open WhatsApp
        </a>
      )}
      <p className="text-center text-lg text-muted">
        <Link href="/login" className={textLink}>
          Back to log in
        </Link>
      </p>
    </div>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 20.5l1.3-4.1A8.5 8.5 0 1 1 8 19.6z" />
      <path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1c-1-.5-1.5-1-2-2l1-1-1-2z" />
    </svg>
  );
}
