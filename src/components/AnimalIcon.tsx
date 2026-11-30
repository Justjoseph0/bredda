import type { AnimalTypeValue } from "@/lib/animals";

// Simple line drawings of a pig, goat, sheep, cow and rabbit head. Inline SVG, no image downloads.
const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function Pig() {
  return (
    <>
      <path {...stroke} d="M6.6 8.4 5.2 3.8l4.6 2.4M17.4 8.4l1.4-4.6-4.6 2.4" />
      <circle {...stroke} cx="12" cy="13" r="7.4" />
      <ellipse {...stroke} cx="12" cy="15.3" rx="3.3" ry="2.3" />
      <circle cx="10.8" cy="15.3" r=".7" fill="currentColor" />
      <circle cx="13.2" cy="15.3" r=".7" fill="currentColor" />
      <circle cx="8.9" cy="10.9" r=".95" fill="currentColor" />
      <circle cx="15.1" cy="10.9" r=".95" fill="currentColor" />
    </>
  );
}

function Goat() {
  return (
    <>
      <path {...stroke} d="M9.4 6.6C8.7 3.6 6.4 2.4 4.4 3.4M14.6 6.6c.7-3 3-4.2 5-3.2" />
      <path {...stroke} d="M8.6 9.2 3.8 10.8l4.9.9M15.4 9.2l4.8 1.6-4.9.9" />
      <path {...stroke} d="M8.4 8c0-1.6 7.2-1.6 7.2 0l-.6 7.6c-.4 2.9-5.6 2.9-6 0L8.4 8Z" />
      <path {...stroke} d="M10.6 18.1 12 21.6l1.4-3.5" />
      <circle cx="10.4" cy="10.8" r=".95" fill="currentColor" />
      <circle cx="13.6" cy="10.8" r=".95" fill="currentColor" />
    </>
  );
}

function Cattle() {
  return (
    <>
      <path {...stroke} d="M7.2 7.2C4.6 7.2 3 5.6 3.1 3.4M16.8 7.2c2.6 0 4.2-1.6 4.1-3.8" />
      <path {...stroke} d="M6.8 9.3 2.6 10.2c.9 1.6 2.9 2.1 4.6 1.6M17.2 9.3l4.2.9c-.9 1.6-2.9 2.1-4.6 1.6" />
      <path {...stroke} d="M7.2 7.2h9.6l-.5 6.6H7.7l-.5-6.6Z" />
      <rect {...stroke} x="6.9" y="13.6" width="10.2" height="7" rx="3.5" />
      <circle cx="10" cy="17.1" r=".75" fill="currentColor" />
      <circle cx="14" cy="17.1" r=".75" fill="currentColor" />
      <circle cx="9.7" cy="10.1" r=".95" fill="currentColor" />
      <circle cx="14.3" cy="10.1" r=".95" fill="currentColor" />
    </>
  );
}

function Sheep() {
  return (
    <>
      <path
        {...stroke}
        d="M7.3 9.6C5.6 9.2 5 7 6.4 6c.2-1.7 2-2.5 3.4-1.6.9-1.3 3.5-1.3 4.4 0 1.4-.9 3.2-.1 3.4 1.6 1.4 1 .8 3.2-.9 3.6"
      />
      <path {...stroke} d="M7.7 10.4 3.4 11.6l4.2 1.3M16.3 10.4l4.3 1.2-4.2 1.3" />
      <path {...stroke} d="M7.6 9.3c.1 3.6.6 7.4 1.8 9.2 1 1.6 4.2 1.6 5.2 0 1.2-1.8 1.7-5.6 1.8-9.2" />
      <path {...stroke} d="M11 17.3h2" />
      <circle cx="10.3" cy="12.4" r=".95" fill="currentColor" />
      <circle cx="13.7" cy="12.4" r=".95" fill="currentColor" />
    </>
  );
}

function Rabbit() {
  return (
    <>
      <path {...stroke} d="M9.4 10.2C7.2 7.8 6 3.2 7.7 2.5c1.8-.7 3.6 3.7 3.5 7.3" />
      <path {...stroke} d="M14.6 10.2c2.2-2.4 3.4-7 1.7-7.7-1.8-.7-3.6 3.7-3.5 7.3" />
      <ellipse {...stroke} cx="12" cy="15.3" rx="6" ry="5.2" />
      <path {...stroke} d="M7.6 16.6 4.4 16M7.8 18 4.8 18.8M16.4 16.6l3.2-.6M16.2 18l3 .8" strokeWidth={1.2} />
      <path d="M11.1 16.4h1.8L12 17.4Z" fill="currentColor" stroke="currentColor" strokeWidth={0.8} strokeLinejoin="round" />
      <circle cx="9.8" cy="14.3" r=".95" fill="currentColor" />
      <circle cx="14.2" cy="14.3" r=".95" fill="currentColor" />
    </>
  );
}

const DRAWINGS = { PIG: Pig, GOAT: Goat, SHEEP: Sheep, CATTLE: Cattle, RABBIT: Rabbit } as const;

export function AnimalIcon({ type, className = "h-6 w-6" }: { type: AnimalTypeValue; className?: string }) {
  const Drawing = DRAWINGS[type];
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <Drawing />
    </svg>
  );
}

/** The animal icon in a soft round tile, used on cards and headers. */
export function AnimalAvatar({ type, size = "md" }: { type: AnimalTypeValue; size?: "sm" | "md" | "lg" }) {
  const box = { sm: "h-10 w-10", md: "h-12 w-12", lg: "h-16 w-16" }[size];
  const icon = { sm: "h-6 w-6", md: "h-7 w-7", lg: "h-10 w-10" }[size];
  return (
    <span className={`flex ${box} shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-800 ring-1 ring-brand-100`}>
      <AnimalIcon type={type} className={icon} />
    </span>
  );
}
