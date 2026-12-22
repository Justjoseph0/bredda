// The Bredda mark: a lowercase "b" on a deep green tile, with an amber dot in its bowl
// for new life. Plain SVG, so it costs a few hundred bytes and stays sharp on any screen.

// tone="light" is for dark backgrounds (the landing page): an off-white tile with a dark "b".
export function LogoMark({ className = "h-9 w-9", tone = "brand" }: { className?: string; tone?: "brand" | "light" }) {
  const light = tone === "light";
  const letter = light ? "#5a2315" : "#fff";
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <rect width="40" height="40" rx="12" fill={light ? "#f6efe4" : "#0b4a31"} />
      <path d="M13 8.5v23" stroke={letter} strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="21.5" cy="23" r="7.4" fill="none" stroke={letter} strokeWidth="4.2" />
      <circle cx="21.5" cy="23" r="2.6" fill="#f5b52e" />
    </svg>
  );
}

export function Logo({ className = "", size = "md" }: { className?: string; size?: "md" | "lg" }) {
  const lg = size === "lg";
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className={lg ? "h-12 w-12" : "h-9 w-9"} />
      <span className={`font-extrabold tracking-tight text-brand-900 ${lg ? "text-3xl" : "text-2xl"}`}>
        Bredda
      </span>
    </span>
  );
}
