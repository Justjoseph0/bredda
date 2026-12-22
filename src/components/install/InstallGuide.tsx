"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckIcon, ChevronRight, PhoneIcon } from "@/components/Icons";
import { accentButton, primaryButton, secondaryButton } from "@/components/styles";
import { currentPlatform, nativeInstall, openInBrowserUrl, type Platform } from "@/lib/install";
import {
  ChromeDots,
  ChromeInstall,
  ChromeMenu,
  HomeScreen,
  InAppDots,
  InAppMenu,
  OpenInBrowser,
  SafariAdd,
  SafariDots,
  SafariMenuShare,
  SafariShare,
  SafariShareSheet,
} from "./drawings";

/*
 * The install guide, full screen. Loaded only when it is needed, so it costs nothing on the
 * pages until then.
 *
 * Voice for each screen: public/audio/install/<audio>.mp3. The speaker button only shows when
 * the file is there. The files, and what each one says:
 *   intro            "Put Bredda on your phone"
 *   android-1..4     Chrome on Android, the four steps below
 *   iphone-0         "Tap the three dots" (only iPhones with iOS 26 and later)
 *   iphone-1..4      Safari on iPhone
 *   open-android-1..3 / open-iphone-1..3   Opened inside Facebook or another app: open in Chrome / Safari
 */

export type GuideStart = "intro" | "steps" | "installed";
export type GuideOutcome = "later" | "installed";

type Step = { audio: string; text: string; picture: React.ReactNode; action?: React.ReactNode };

const pic = "h-full w-auto max-w-full drop-shadow-xl";

function stepsFor(platform: Platform): Step[] {
  if (platform.browser === "other") {
    const os = platform.os;
    const name = os === "ios" ? "Safari" : "Chrome";
    const prefix = os === "ios" ? "open-iphone" : "open-android";
    return [
      {
        audio: `${prefix}-1`,
        text: `Open Bredda in ${name}`,
        picture: <OpenInBrowser os={os} className={pic} />,
        action: (
          <a href={openInBrowserUrl(os)} className={accentButton}>
            Open in {name}
          </a>
        ),
      },
      { audio: `${prefix}-2`, text: "Or tap the three dots", picture: <InAppDots className={pic} /> },
      { audio: `${prefix}-3`, text: `Tap Open in ${name}`, picture: <InAppMenu os={os} className={pic} /> },
    ];
  }
  if (platform.os === "ios") {
    const steps: Step[] = [];
    if (platform.newSafari) {
      steps.push({ audio: "iphone-0", text: "Tap the three dots", picture: <SafariDots className={pic} /> });
    }
    steps.push(
      {
        audio: "iphone-1",
        text: "Tap the Share button",
        picture: platform.newSafari ? <SafariMenuShare className={pic} /> : <SafariShare className={pic} />,
      },
      { audio: "iphone-2", text: "Tap Add to Home Screen", picture: <SafariShareSheet className={pic} /> },
      { audio: "iphone-3", text: "Tap Add", picture: <SafariAdd className={pic} /> },
      { audio: "iphone-4", text: "Bredda is on your phone", picture: <HomeScreen className={pic} /> },
    );
    return steps;
  }
  return [
    { audio: "android-1", text: "Tap the three dots", picture: <ChromeDots className={pic} /> },
    { audio: "android-2", text: "Tap Add to home screen", picture: <ChromeMenu className={pic} /> },
    { audio: "android-3", text: "Tap Install", picture: <ChromeInstall className={pic} /> },
    { audio: "android-4", text: "Bredda is on your phone", picture: <HomeScreen className={pic} /> },
  ];
}

export default function InstallGuide({
  start,
  onClose,
}: {
  start: GuideStart;
  onClose: (outcome: GuideOutcome) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [screen, setScreen] = useState<GuideStart>(start);
  const [steps] = useState(() => stepsFor(currentPlatform()));
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);

  // Ask for all the voice files up front (tiny requests, no sound downloaded), so each step's
  // speaker button is ready the moment the step shows.
  useEffect(() => {
    for (const name of ["intro", "android-4", ...steps.map((s) => s.audio)]) audioExists(name);
  }, [steps]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    // The page behind should not scroll while the guide is open.
    document.documentElement.classList.add("overflow-hidden");
    return () => document.documentElement.classList.remove("overflow-hidden");
  }, []);

  // Move focus to the heading of each new screen, so screen readers read it first.
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>("[data-heading]")?.focus({ preventScroll: true });
  }, [screen, index]);

  async function install() {
    setBusy(true);
    const result = await nativeInstall();
    setBusy(false);
    if (result === "accepted") setScreen("installed");
    else if (result === "dismissed") onClose("later");
    else setScreen("steps");
  }

  function back() {
    if (index > 0) setIndex(index - 1);
    else if (start === "intro") setScreen("intro");
    else onClose("later");
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Put Bredda on your phone"
      onCancel={(e) => {
        // The phone's back gesture: one step back, like the Back button.
        if (screen === "steps" && (index > 0 || start === "intro")) {
          e.preventDefault();
          back();
        } else {
          e.preventDefault();
          onClose(screen === "installed" ? "installed" : "later");
        }
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-ink backdrop:bg-ink/60"
    >
      {screen === "intro" && <Intro busy={busy} onInstall={install} onLater={() => onClose("later")} />}
      {screen === "steps" && (
        <StepScreen
          key={index}
          step={steps[index]}
          index={index}
          count={steps.length}
          canGoBack={index > 0 || start === "intro"}
          onBack={back}
          onNext={() => (index < steps.length - 1 ? setIndex(index + 1) : onClose("later"))}
          onClose={() => onClose("later")}
        />
      )}
      {screen === "installed" && <Installed onDone={() => onClose("installed")} />}
    </dialog>
  );
}

/** The first screen: Bredda on a phone's home screen, one big Install button, a small Later. */
function Intro({ busy, onInstall, onLater }: { busy: boolean; onInstall: () => void; onLater: () => void }) {
  return (
    <div className="flex h-full flex-col bg-brand-800 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 text-paper">
      <div className="flex h-16 justify-end">
        <Speaker name="intro" tone="dark" />
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center py-3">
        <HomeScreen finger={false} className="h-full max-h-[26rem] w-auto max-w-full drop-shadow-[0_12px_18px_rgb(28_8_2/0.5)]" />
      </div>
      <div className="mx-auto w-full max-w-md">
        <h1 data-heading tabIndex={-1} className="mb-5 text-center text-[2rem] font-extrabold leading-tight tracking-tight outline-none">
          Put Bredda on your phone
        </h1>
        <button type="button" onClick={onInstall} disabled={busy} className={`${accentButton} h-16 text-xl`}>
          <PhoneIcon className="h-7 w-7" />
          Install
        </button>
        <button
          type="button"
          onClick={onLater}
          className="mx-auto mt-2 flex h-12 items-center px-6 text-lg font-bold text-paper-muted underline decoration-2 underline-offset-4 active:text-white"
        >
          Later
        </button>
      </div>
    </div>
  );
}

function StepScreen({
  step,
  index,
  count,
  canGoBack,
  onBack,
  onNext,
  onClose,
}: {
  step: Step;
  index: number;
  count: number;
  canGoBack: boolean;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const last = index === count - 1;
  return (
    <div className="flex h-full flex-col bg-cream px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
      <div className="mx-auto flex h-14 w-full max-w-md items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-ml-1 flex h-12 w-12 items-center justify-center rounded-full text-ink active:bg-black/5"
        >
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <ol className="flex gap-2" aria-label={`Step ${index + 1} of ${count}`}>
          {Array.from({ length: count }, (_, i) => (
            <li
              key={i}
              className={`h-3 rounded-full transition-[width] ${
                i === index ? "w-8 bg-brand-800" : i < index ? "w-3 bg-brand-800/50" : "w-3 bg-line"
              }`}
            />
          ))}
        </ol>
        <span className="w-12" />
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center py-2">{step.picture}</div>

      <div className="mx-auto w-full max-w-md">
        <div className="mb-4 flex min-h-[4.5rem] items-center justify-center gap-3">
          <Speaker name={step.audio} />
          <h2 data-heading tabIndex={-1} className="text-balance text-center text-[1.75rem] font-extrabold leading-tight tracking-tight outline-none">
            {step.text}
          </h2>
        </div>
        {step.action && <div className="mb-3">{step.action}</div>}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onBack}
            className={`${secondaryButton} h-16 text-xl ${canGoBack ? "" : "invisible"}`}
          >
            <ArrowLeft className="h-6 w-6" />
            Back
          </button>
          <button type="button" onClick={onNext} className={`${primaryButton} h-16 text-xl`}>
            {last ? (
              <>
                <CheckIcon className="h-6 w-6" />
                Done
              </>
            ) : (
              <>
                Next
                <ChevronRight className="h-6 w-6" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

/** After the phone's own install box said yes. */
function Installed({ onDone }: { onDone: () => void }) {
  return (
    <div className="flex h-full flex-col bg-cream px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
      <div className="h-14" />
      <div className="flex min-h-0 flex-1 items-center justify-center py-2">
        <HomeScreen className={pic} />
      </div>
      <div className="mx-auto w-full max-w-md">
        <div className="mb-4 flex min-h-[4.5rem] items-center justify-center gap-3">
          <Speaker name="android-4" />
          <h2 data-heading tabIndex={-1} className="text-balance text-center text-[1.75rem] font-extrabold leading-tight tracking-tight outline-none">
            Bredda is on your phone
          </h2>
        </div>
        <button type="button" onClick={onDone} className={`${primaryButton} h-16 text-xl`}>
          <CheckIcon className="h-6 w-6" />
          Done
        </button>
      </div>
    </div>
  );
}

// ---- The voice ---------------------------------------------------------------------------

const AUDIO_DIR = "/audio/install";
const known = new Map<string, Promise<boolean>>();

/** Whether the voice file is there. Asked once per file, with a tiny HEAD request. */
function audioExists(name: string): Promise<boolean> {
  let p = known.get(name);
  if (!p) {
    p = fetch(`${AUDIO_DIR}/${name}.mp3`, { method: "HEAD" })
      .then((r) => r.ok && (r.headers.get("content-type") ?? "").startsWith("audio"))
      .catch(() => false);
    known.set(name, p);
  }
  return p;
}

function Speaker({ name, tone = "light" }: { name: string; tone?: "light" | "dark" }) {
  const [exists, setExists] = useState(false);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let live = true;
    audioExists(name).then((ok) => live && setExists(ok));
    return () => {
      live = false;
      audio.current?.pause();
    };
  }, [name]);

  if (!exists) return null;

  function toggle() {
    if (!audio.current) {
      // Downloaded only when tapped: no data spent on voices nobody plays.
      const a = new Audio(`${AUDIO_DIR}/${name}.mp3`);
      a.onended = () => setPlaying(false);
      a.onpause = () => setPlaying(false);
      a.onplay = () => setPlaying(true);
      audio.current = a;
    }
    const a = audio.current;
    if (a.paused) {
      a.currentTime = 0;
      a.play().catch(() => setPlaying(false));
    } else {
      a.pause();
    }
  }

  const colours =
    tone === "dark"
      ? "bg-paper text-brand-900 active:bg-paper-muted"
      : "bg-accent-400 text-action shadow-accent active:bg-accent-500";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={playing ? "Stop the voice" : "Play the voice"}
      aria-pressed={playing}
      className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 ${colours}`}
    >
      <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {playing ? (
          // Playing: a stop square.
          <rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" />
        ) : (
          <>
            <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
            <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
          </>
        )}
      </svg>
    </button>
  );
}
