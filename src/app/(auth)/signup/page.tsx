import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { signup, signupCode } from "@/app/actions/auth";
import { AuthForm } from "@/components/AuthForm";
import { GoogleOption, GoogleProblem } from "@/components/google/GoogleAuth";
import { card, textLink } from "@/components/styles";
import { SIGNUP_CLOSED, signupMode } from "@/lib/verification";

export const metadata = { title: "Create account · Bredda" };

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <main>
      <h1 className="text-3xl font-extrabold tracking-tight">Create your account</h1>
      <Suspense fallback={null}>
        <GoogleProblem searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<div className={`${card} mt-6 h-96`} aria-busy="true" />}>
        <Signup />
      </Suspense>
    </main>
  );
}

async function Signup() {
  // Read the settings when the page is opened, not when the app is built.
  await connection();
  const mode = signupMode();
  if (mode === "closed") {
    return (
      <div className={`${card} mt-6 space-y-4 p-5`}>
        <p className="text-xl font-bold">{SIGNUP_CLOSED}</p>
        <p className="text-lg text-muted">
          Already have an account?{" "}
          <Link href="/login" className={textLink}>
            Log in
          </Link>
        </p>
      </div>
    );
  }
  return (
    <>
      <p className="mb-6 mt-1 text-lg text-muted">
        {mode === "sms"
          ? "Use your phone number and choose a PIN. We will send you a code by SMS."
          : "Use your phone number and choose a PIN you will remember."}
      </p>
      <AuthForm
        mode="signup"
        action={signup}
        codeAction={signupCode}
        needsInvite={mode === "invite"}
        below={
          // Google opens new accounts only while sign-up is by SMS. With an invite code (or closed),
          // Google only logs in accounts that have it, from the login page.
          mode === "sms" || mode === "open" ? (
            <GoogleOption
              hint={
                <>
                  Already use Bredda with your phone number?{" "}
                  <Link href="/login" className={textLink}>
                    Log in
                  </Link>{" "}
                  with it, then add Google in Settings.
                </>
              }
            />
          ) : null
        }
      />
    </>
  );
}
