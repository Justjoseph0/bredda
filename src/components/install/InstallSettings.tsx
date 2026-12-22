"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LogoMark } from "@/components/Logo";
import { PhoneIcon } from "@/components/Icons";
import { accentButton, card } from "@/components/styles";
import { PROMPT_EVENT, checkInstalledApp, isInstalled, nativeInstall } from "@/lib/install";
import { needsInstallFirst } from "@/lib/push-client";
import type { GuideStart } from "./InstallGuide";

const InstallGuide = dynamic(() => import("./InstallGuide"), { ssr: false });

function subscribe(onChange: () => void) {
  window.addEventListener(PROMPT_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(PROMPT_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * "Put Bredda on your phone" in Settings. Hidden once Bredda is installed, and on an iPhone
 * when the phone reminders card above already offers it (`remindersOfferIt`).
 */
export function InstallSettings({ remindersOfferIt = false }: { remindersOfferIt?: boolean }) {
  // Hidden until the phone says it is not installed: never flashes in the installed app.
  const installed = useSyncExternalStore(subscribe, isInstalled, () => true);
  const [knownInstalled, setKnownInstalled] = useState(false);
  const [guide, setGuide] = useState<GuideStart | null>(null);

  useEffect(() => {
    checkInstalledApp().then(setKnownInstalled);
  }, []);

  if ((installed || knownInstalled) && !guide) return null;
  // Only reached after hydration (the server snapshot says installed), so reading the phone is safe.
  if (remindersOfferIt && needsInstallFirst() && !guide) return null;

  async function install() {
    // The phone's own install box must open straight from the tap, before anything loads.
    const result = await nativeInstall();
    if (result === "accepted") setGuide("installed");
    else if (result === "unavailable") setGuide("steps");
  }

  return (
    <section>
      <h2 className="mb-3 text-xl font-extrabold tracking-tight">On your phone</h2>
      <div className={`${card} p-5`}>
        <div className="mb-4 flex items-center gap-4">
          <span aria-hidden className="flex h-20 w-12 shrink-0 items-center justify-center rounded-xl border-[5px] border-ink bg-white">
            <LogoMark className="h-7 w-7" />
          </span>
          <p className="text-xl font-extrabold leading-snug">Put Bredda on your phone</p>
        </div>
        <button type="button" onClick={install} className={accentButton}>
          <PhoneIcon className="h-6 w-6" />
          Install
        </button>
      </div>
      {guide && (
        <InstallGuide
          start={guide}
          onClose={() => setGuide(null)}
        />
      )}
    </section>
  );
}
