import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pb-12 pt-3">
      <header className="mb-6 flex h-14 items-center">
        <Link href="/" aria-label="Bredda home" className="-ml-1 rounded-xl p-1">
          <Logo />
        </Link>
      </header>
      {children}
      <p className="mt-10 text-center text-base">
        <Link href="/privacy" className="text-muted underline underline-offset-4">
          Privacy
        </Link>
      </p>
    </div>
  );
}
