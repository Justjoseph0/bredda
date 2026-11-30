import { signup } from "@/app/actions/auth";
import { AuthForm } from "@/components/AuthForm";

export const metadata = { title: "Create account · Bredda" };

export default function SignupPage() {
  return (
    <main>
      <h1 className="text-3xl font-extrabold tracking-tight">Create your account</h1>
      <p className="mb-6 mt-1 text-lg text-muted">Use your phone number and choose a PIN you will remember.</p>
      <AuthForm mode="signup" action={signup} />
    </main>
  );
}
