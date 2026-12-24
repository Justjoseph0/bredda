"use client";

import { useState } from "react";

/**
 * On a phone the filters hide behind a "Filter" button (open when one is in use); on a laptop
 * they are always shown in the search bar's row.
 */
export function FilterToggle({ active, children }: { active: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(active > 0);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="farmer-filters"
        onClick={() => setOpen(!open)}
        className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border-2 border-line bg-white px-5 text-lg font-bold text-brand-800 active:bg-brand-50 lg:hidden"
      >
        {active ? `Filter (${active})` : "Filter"}
        <span aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`}>
          ▾
        </span>
      </button>
      <div id="farmer-filters" className={`${open ? "grid" : "hidden"} gap-3 lg:contents`}>
        {children}
      </div>
    </>
  );
}
