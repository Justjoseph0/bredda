import { login } from "@/app/actions/auth";
import { AuthForm } from "@/components/AuthForm";

export const metadata = { title: "Log in · Bredda" };

export default function LoginPage() {
  return (
    <main>
      <h1 className="text-3xl font-extrabold tracking-tight">Welcome back</h1>
      <p className="mb-6 mt-1 text-lg text-muted">Log in with your phone number and PIN.</p>
      <AuthForm mode="login" action={login} />
    </main>
  );
}
