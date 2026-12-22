"use client";

import { useEffect, useRef, useState } from "react";

// Files made by scripts/make-photos.ts. Phones get one 4:3 file (65 KB), already cut to this box.
const PHONE = "/photos/landing/sow-phone.webp";
const WIDE = [1280, 1920, 2560].map((w) => `/photos/landing/sow-${w}.webp ${w}w`).join(", ");

/**
 * Full-width photo of a sow with her piglets, under the first screen. Her face is lower left and
 * the piglets lower right, so the box cuts from the top. It sits right under the first screen,
 * so it is downloaded only once the visitor starts scrolling (or it comes into view), never
 * with the first screen.
 */
export function SowPhoto() {
  const box = useRef<HTMLDivElement>(null);
  const [load, setLoad] = useState(false);

  useEffect(() => {
    const go = () => setLoad(true);
    if (window.scrollY > 0) return go();
    window.addEventListener("scroll", go, { once: true, passive: true });
    const io = new IntersectionObserver((entries) => entries.some((e) => e.intersectionRatio > 0) && go());
    if (box.current) io.observe(box.current);
    return () => {
      window.removeEventListener("scroll", go);
      io.disconnect();
    };
  }, []);

  return (
    <div ref={box} className="aspect-[4/3] max-h-[85svh] w-full bg-brand-900 sm:aspect-[16/9] lg:aspect-[21/9]">
      {load && (
        <picture>
          <source media="(max-width: 639px)" srcSet={PHONE} />
          <img
            srcSet={WIDE}
            sizes="100vw"
            src="/photos/landing/sow-1280.webp"
            alt="A sow lying on her side in a pen while her piglets feed."
            decoding="async"
            style={{ objectPosition: "25% 80%" }}
            className="block h-full w-full object-cover"
          />
        </picture>
      )}
    </div>
  );
}
