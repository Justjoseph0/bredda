import { ForgotPinForm } from "@/components/ForgotPinForm";

export const metadata = { title: "Forgot PIN · Bredda" };

export default function ForgotPinPage() {
  return (
    <main>
      <h1 className="mb-1 text-3xl font-extrabold tracking-tight">Forgot your PIN?</h1>
      <ForgotPinForm />
    </main>
  );
}
