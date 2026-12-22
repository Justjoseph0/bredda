import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ForgotPinForm } from "@/components/ForgotPinForm";
import { card, primaryButton, textLink } from "@/components/styles";
import { WhatsAppIcon } from "@/components/Icons";
import { supportWhatsAppLink } from "@/lib/verification";
import { verifyNowReady } from "@/lib/verifynow";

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
  if (verifyNowReady()) return <ForgotPinForm />;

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
