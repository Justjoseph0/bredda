import { login } from "@/app/actions/auth";
import { AuthForm } from "@/components/AuthForm";

export const metadata = { title: "Log in · Bredda" };

export default function LoginPage() {
  return (
    <main>
      <h1 className="mb-2 text-3xl font-bold">Log in</h1>
      <p className="mb-8 text-lg text-stone-700">Enter your phone number and PIN.</p>
      <AuthForm mode="login" action={login} />
    </main>
  );
}
