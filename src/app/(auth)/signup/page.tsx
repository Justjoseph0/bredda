import { signup } from "@/app/actions/auth";
import { AuthForm } from "@/components/AuthForm";

export const metadata = { title: "Create account · Bredda" };

export default function SignupPage() {
  return (
    <main>
      <h1 className="mb-2 text-3xl font-bold">Create account</h1>
      <p className="mb-8 text-lg text-stone-700">Use your phone number and choose a PIN you will remember.</p>
      <AuthForm mode="signup" action={signup} />
    </main>
  );
}
