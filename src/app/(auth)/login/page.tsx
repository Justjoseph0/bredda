import { Suspense } from "react";
import { login } from "@/app/actions/auth";
import { AuthForm } from "@/components/AuthForm";
import { GoogleOption, GoogleProblem } from "@/components/google/GoogleAuth";

export const metadata = { title: "Log in · Bredda" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main>
      <h1 className="text-3xl font-extrabold tracking-tight">Welcome back</h1>
      <p className="mb-6 mt-1 text-lg text-muted">Log in with your phone number and PIN.</p>
      <Suspense fallback={null}>
        <GoogleProblem searchParams={searchParams} />
      </Suspense>
      <AuthForm
        mode="login"
        action={login}
        below={
          <Suspense fallback={null}>
            <GoogleOption />
          </Suspense>
        }
      />
    </main>
  );
}
