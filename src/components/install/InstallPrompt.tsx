"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { checkInstalledApp, guideIsDue, remindLater } from "@/lib/install";
import type { GuideOutcome } from "./InstallGuide";

// The guide itself (screens and drawings) is downloaded only when it is about to show.
const InstallGuide = dynamic(() => import("./InstallGuide"), { ssr: false });

/** Wait a moment first, so the farmer sees the page (and their new animal) before the guide. */
const SHOW_AFTER_MS = 900;

/**
 * Shows the install guide full screen by itself, on pages shown only to farmers with at least
 * one animal. After "Later" it comes back in 3 days, at most 2 more times; never once Bredda is
 * installed (see src/lib/install.ts).
 */
export function InstallPrompt() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!guideIsDue()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let live = true;
    checkInstalledApp().then((installed) => {
      if (live && !installed) timer = setTimeout(() => setOpen(true), SHOW_AFTER_MS);
    });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  if (!open) return null;
  return (
    <InstallGuide
      start="intro"
      onClose={(outcome: GuideOutcome) => {
        if (outcome === "later") remindLater();
        setOpen(false);
      }}
    />
  );
}
