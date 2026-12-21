"use client";

import { useState } from "react";

/** A list that shows the first few items, then a "Show all" button for the rest. */
export function ShowMore({
  children,
  first = 3,
  className,
}: {
  children: React.ReactNode[];
  first?: number;
  className?: string;
}) {
  const [all, setAll] = useState(false);
  const hidden = children.length - first;
  return (
    <>
      <ul className={className}>{all || hidden <= 0 ? children : children.slice(0, first)}</ul>
      {!all && hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-3 flex h-14 w-full items-center justify-center rounded-2xl border-2 border-line bg-white text-lg font-extrabold text-ink active:bg-stone-100"
        >
          Show all ({children.length})
        </button>
      )}
    </>
  );
}
