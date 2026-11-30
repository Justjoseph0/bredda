import Link from "next/link";

const tabs = [
  { href: "/today", label: "Today" },
  { href: "/animals", label: "My animals" },
] as const;

// Two big tabs at the top of the main screens.
export function AppNav({ current }: { current: "/today" | "/animals" }) {
  return (
    <nav className="mb-6 grid grid-cols-2 gap-2 rounded-2xl bg-stone-200 p-1">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.href === current ? "page" : undefined}
          className={`flex h-12 items-center justify-center rounded-xl text-lg font-semibold ${
            t.href === current ? "bg-white text-green-800 shadow-sm" : "text-stone-700"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
