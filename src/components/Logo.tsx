// The Bredda mark: a lowercase "b" on a laterite tile, with an ear-tag yellow dot in its bowl
// for new life. Plain SVG, so it costs a few hundred bytes and stays sharp on any screen.
// Colours come from the theme in globals.css.

// tone="light" is for dark backgrounds (the landing page): an off-white tile with a dark "b".
export function LogoMark({ className = "h-9 w-9", tone = "brand" }: { className?: string; tone?: "brand" | "light" }) {
  const light = tone === "light";
  const letter = light ? "stroke-brand-900" : "stroke-white";
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <rect width="40" height="40" rx="12" className={light ? "fill-paper" : "fill-brand-800"} />
      <path d="M13 8.5v23" className={letter} strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="21.5" cy="23" r="7.4" fill="none" className={letter} strokeWidth="4.2" />
      <circle cx="21.5" cy="23" r="2.6" className="fill-accent-400" />
    </svg>
  );
}

export function Logo({ className = "", size = "md" }: { className?: string; size?: "md" | "lg" }) {
  const lg = size === "lg";
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className={lg ? "h-12 w-12" : "h-9 w-9"} />
      <span className={`font-extrabold tracking-tight text-brand-800 ${lg ? "text-3xl" : "text-2xl"}`}>
        Bredda
      </span>
    </span>
  );
}
