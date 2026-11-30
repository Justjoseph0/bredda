import Link from "next/link";
import { primaryButton } from "@/components/styles";

export default function NotFound() {
  return (
    <main className="space-y-6 pt-10 text-center">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <p className="text-lg text-stone-700">This animal or page does not exist.</p>
      <Link href="/animals" className={primaryButton}>
        Go to my animals
      </Link>
    </main>
  );
}
