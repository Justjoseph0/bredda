"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { getPushStatus } from "@/app/actions/push";
import { checkInstalledApp, guideHasTriesLeft, guideIsDue, remindLater } from "@/lib/install";
import {
  CROSSING_SAVED_EVENT,
  PUSH_MAX_LATER,
  currentSubscription,
  needsInstallFirst,
  permission,
  readPushLocal,
  writePushLocal,
} from "@/lib/push-client";

// Downloaded only when about to show.
const RemindScreen = dynamic(() => import("./RemindScreen"), { ssr: false });
const InstallGuide = dynamic(() => import("@/components/install/InstallGuide"), { ssr: false });

/** Wait a moment first, so the farmer sees the page (and what they just saved). */
const SHOW_AFTER_MS = 900;

type Trigger = "crossing" | "today";

/**
 * Offers phone reminders ("Bredda will remind you"), never on its own when a page loads:
 *   - after a crossing is saved;
 *   - once on Today, when a job is waiting or coming up (`hasJobs`);
 *   - on Today after logging in again on a phone where reminders were on, for a one-tap restore.
 * At most 3 times ("Later"), never while the install guide is showing or due, and never when
 * reminders are already on or blocked. On an iPhone not yet installed, the install guide comes
 * first, because iPhones only allow reminders in the home-screen app.
 */
export function PushPrompt({ hasJobs }: { hasJobs?: boolean }) {
  const [screen, setScreen] = useState<{ kind: "remind"; publicKey: string } | { kind: "install" } | null>(null);

  useEffect(() => {
    let live = true;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function consider(trigger: Trigger) {
      if (busy) return;
      busy = true;
      try {
        const local = readPushLocal();
        if (local.later >= PUSH_MAX_LATER) return;
        if (trigger === "today" && !local.wasOn && (!hasJobs || local.todayShown)) return;
        // The install guide's turn: it shows by itself on this visit.
        if (guideIsDue() && !(await checkInstalledApp())) return;

        if (needsInstallFirst()) {
          // iPhone in Safari: reminders need Bredda on the home screen first.
          if (trigger === "crossing" && guideHasTriesLeft() && live) {
            timer = setTimeout(() => live && setScreen({ kind: "install" }), SHOW_AFTER_MS);
          }
          return;
        }
        const allowed = permission();
        if (allowed === "unsupported" || allowed === "denied") return;

        const sub = await currentSubscription();
        const status = await getPushStatus(sub?.endpoint ?? null).catch(() => null);
        if (!live || !status?.configured || !status.publicKey) return;
        if (status.on) {
          writePushLocal({ wasOn: true });
          return;
        }
        if (trigger === "today" && !local.wasOn) writePushLocal({ todayShown: true });
        const publicKey = status.publicKey;
        timer = setTimeout(() => live && setScreen({ kind: "remind", publicKey }), SHOW_AFTER_MS);
      } finally {
        busy = false;
      }
    }

    const onCrossing = () => consider("crossing");
    window.addEventListener(CROSSING_SAVED_EVENT, onCrossing);
    if (hasJobs !== undefined) consider("today");
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener(CROSSING_SAVED_EVENT, onCrossing);
    };
  }, [hasJobs]);

  if (screen?.kind === "install") {
    return (
      <InstallGuide
        start="intro"
        onClose={(outcome) => {
          if (outcome === "later") remindLater();
          setScreen(null);
        }}
      />
    );
  }
  if (screen?.kind === "remind") {
    return (
      <RemindScreen
        publicKey={screen.publicKey}
        onClose={(outcome) => {
          if (outcome === "later") writePushLocal({ later: readPushLocal().later + 1 });
          setScreen(null);
        }}
      />
    );
  }
  return null;
}
