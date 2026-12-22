"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ANIMAL_TYPES, type AnimalTypeValue } from "@/lib/animals";

// Files made by scripts/make-photos.ts: tall 4:5 for wide screens, short 3:2 for phones, each cut
// so the face stays clear of the tag on the bottom left corner.
const FILE: Record<AnimalTypeValue, string> = {
  PIG: "pig",
  GOAT: "goat",
  SHEEP: "sheep",
  CATTLE: "cattle",
  RABBIT: "rabbit",
};
const WIDE = "(min-width: 768px)";
const src = (a: AnimalTypeValue, shape: "tall" | "phone") => `/photos/calculator/${FILE[a]}-${shape}.webp`;

type Status = "loading" | "loaded" | "failed";

/**
 * Which animal the calculator shows. A tap selects the button at once; the photo, the tag and the
 * list switch together once the new photo is ready (or has failed, or after a short wait on a slow
 * line), so the photo and the date on the tag change at the same moment.
 */
export function useShownAnimal(animal: AnimalTypeValue, status: Partial<Record<AnimalTypeValue, Status>>) {
  const [shown, setShown] = useState(animal);
  const [waited, setWaited] = useState<AnimalTypeValue | null>(null);
  const ready = status[animal] === "loaded" || status[animal] === "failed";
  useEffect(() => {
    if (ready) return;
    const wait = setTimeout(() => setWaited(animal), 1200);
    return () => clearTimeout(wait);
  }, [animal, ready]);
  if (shown !== animal && (ready || waited === animal)) setShown(animal);
  return shown;
}

/**
 * The selected animal's photo with the tag over its bottom left corner. Only the first animal's
 * photo is loaded, once the calculator is near the screen; the others are fetched once someone uses the calculator
 * (`loadAll`). The box keeps one size for every animal, so nothing below it moves. If a photo
 * fails, the box stays empty and the tag sits in the middle of it, at the size it had before.
 */
export function CalculatorPhoto({
  shown,
  loadAll,
  status,
  setStatus,
  tag,
}: {
  shown: AnimalTypeValue;
  loadAll: boolean;
  status: Partial<Record<AnimalTypeValue, Status>>;
  setStatus: (a: AnimalTypeValue, s: Status) => void;
  tag: (className: string) => ReactNode;
}) {
  const failed = status[shown] === "failed";
  // Nothing is fetched until the calculator is half a screen away: not with the first screen.
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver((entries) => entries.some((e) => e.intersectionRatio > 0) && setNear(true), {
      rootMargin: "50% 0px",
    });
    if (box.current) io.observe(box.current);
    return () => io.disconnect();
  }, []);
  return (
    // The space under the photo is where the tag hangs down; the list starts below it.
    <div className="relative w-full pb-10 md:pb-16">
      <div ref={box} className="relative aspect-[3/2] w-full overflow-hidden md:aspect-[4/5]">
        {ANIMAL_TYPES.filter((a) => (a === shown && near) || loadAll).map((a) => (
          <Photo key={a} animal={a} visible={a === shown && status[a] === "loaded"} setStatus={setStatus} />
        ))}
      </div>
      {failed
        ? tag("absolute inset-x-0 top-0 bottom-10 mx-auto flex w-[min(48vw,13rem)] flex-col justify-center md:bottom-16 md:w-[21rem]")
        : tag("absolute bottom-0 -left-4 w-[min(8.5rem,38vw)] md:-left-14 md:w-[12rem]")}
    </div>
  );
}

type PhotoProps = { animal: AnimalTypeValue; visible: boolean; setStatus: (a: AnimalTypeValue, s: Status) => void };

function Photo({ animal, visible, setStatus }: PhotoProps) {
  const img = useRef<HTMLImageElement>(null);
  const onStatus = (s: Status) => setStatus(animal, s);
  useEffect(() => {
    // It may have finished before React was ready to hear about it.
    const el = img.current;
    if (el?.complete) setStatus(animal, el.naturalWidth > 0 ? "loaded" : "failed");
  }, [animal, setStatus]);
  return (
    <picture>
      <source media={WIDE} srcSet={src(animal, "tall")} />
      <img
        ref={img}
        src={src(animal, "phone")}
        alt=""
        decoding="async"
        onLoad={() => onStatus("loaded")}
        onError={() => onStatus("failed")}
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${visible ? "opacity-100" : "opacity-0"}`}
      />
    </picture>
  );
}
