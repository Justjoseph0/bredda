"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, useTransition } from "react";
import { getPushStatus, sendTestPush, turnOffPush, turnOnPush } from "@/app/actions/push";
import { BellIcon } from "@/components/Icons";
import { card, secondaryButton } from "@/components/styles";
import {
  askAndSubscribe,
  currentSubscription,
  needsInstallFirst,
  permission,
  unsubscribeHere,
  writePushLocal,
} from "@/lib/push-client";
import { BlockedSteps } from "./BlockedSteps";

const InstallGuide = dynamic(() => import("@/components/install/InstallGuide"), { ssr: false });

type View = "loading" | "install-first" | "unsupported" | "blocked" | "switch";

const OFFLINE = "Could not save. Check your internet and try again.";

/** "Phone reminders" in Settings, for this phone. Shown only when reminders are set up on the server. */
export function PushSettings() {
  const [view, setView] = useState<View>("loading");
  const [on, setOn] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [guide, setGuide] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      if (needsInstallFirst()) return live && setView("install-first");
      const allowed = permission();
      if (allowed === "unsupported") return live && setView("unsupported");
      if (allowed === "denied") return live && setView("blocked");
      const sub = await currentSubscription();
      const status = await getPushStatus(sub?.endpoint ?? null).catch(() => null);
      if (!live) return;
      setPublicKey(status?.publicKey ?? null);
      setOn(Boolean(status?.on));
      setView("switch");
    })();
    return () => {
      live = false;
    };
  }, []);

  function toggle() {
    const next = !on;
    setMessage(null);
    startTransition(async () => {
      if (next) {
        if (!publicKey) return setMessage({ tone: "error", text: OFFLINE });
        const result = await askAndSubscribe(publicKey);
        if (result.status === "blocked") return setView("blocked");
        if (result.status !== "on") {
          return setMessage({ tone: "error", text: result.status === "dismissed" ? "Reminders are still off." : OFFLINE });
        }
        const saved = await turnOnPush(result.subscription).catch(() => ({ ok: false as const, error: OFFLINE }));
        if (!saved.ok) return setMessage({ tone: "error", text: saved.error });
        writePushLocal({ wasOn: true });
        setOn(true);
        setMessage({ tone: "ok", text: "Saved. Reminders are on for this phone." });
      } else {
        const endpoint = await unsubscribeHere();
        const saved = await turnOffPush(endpoint).catch(() => ({ ok: false as const, error: OFFLINE }));
        if (!saved.ok) return setMessage({ tone: "error", text: saved.error });
        writePushLocal({ wasOn: false });
        setOn(false);
        setMessage({ tone: "ok", text: "Saved. Reminders are off for this phone." });
      }
    });
  }

  function test() {
    setMessage(null);
    startTransition(async () => {
      const result = await sendTestPush().catch(() => ({ ok: false as const, error: "Could not send. Check your internet and try again." }));
      setMessage(result.ok ? { tone: "ok", text: "Sent. It should arrive in a few seconds." } : { tone: "error", text: result.error });
    });
  }

  return (
    <div className={`${card} mb-3 p-4`} data-push-settings={view}>
      {view === "loading" && (
        <div className="flex items-center gap-4 p-1">
          <Badge />
          <span className="text-lg font-extrabold">Phone reminders</span>
        </div>
      )}

      {view === "install-first" && (
        <div>
          <div className="flex items-center gap-4 p-1">
            <Badge />
            <span className="text-lg font-extrabold">Phone reminders</span>
          </div>
          <p className="mt-3 text-base text-muted">On iPhone, put Bredda on your home screen first. Then open it from there.</p>
          <button type="button" onClick={() => setGuide(true)} className={`${secondaryButton} mt-3`}>
            Put Bredda on your phone
          </button>
          {guide && <InstallGuide start="steps" onClose={() => setGuide(false)} />}
        </div>
      )}

      {view === "unsupported" && (
        <div>
          <div className="flex items-center gap-4 p-1">
            <Badge />
            <span className="text-lg font-extrabold">Phone reminders</span>
          </div>
          <p className="mt-3 text-base text-muted">This browser cannot get reminders. Open Bredda in Chrome to get them.</p>
        </div>
      )}

      {view === "blocked" && (
        <div>
          <div className="flex items-center gap-4 p-1">
            <Badge />
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-extrabold">Phone reminders</span>
              <span className="block text-base font-semibold text-red-800">Blocked on this phone</span>
            </span>
          </div>
          <p className="mb-3 mt-3 text-base font-bold">To turn them back on:</p>
          <BlockedSteps />
        </div>
      )}

      {view === "switch" && (
        <div>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby="push-label"
            aria-describedby="push-help"
            onClick={toggle}
            disabled={pending}
            className="flex w-full items-center gap-4 rounded-2xl p-1 text-left disabled:cursor-wait"
          >
            <Badge />
            <span className="min-w-0 flex-1">
              <span id="push-label" className="block text-lg font-extrabold">
                Phone reminders
              </span>
              <span className="block text-base font-semibold text-muted">{on ? "On" : "Off"}</span>
            </span>
            <span aria-hidden className={`relative h-9 w-16 shrink-0 rounded-full transition-colors ${on ? "bg-brand-700" : "bg-stone-300"}`}>
              <span className={`absolute left-1 top-1 h-7 w-7 rounded-full bg-white shadow-md transition-transform ${on ? "translate-x-7" : ""}`} />
            </span>
          </button>
          <p id="push-help" className="mt-3 text-base text-muted">
            {on
              ? "A message on this phone in the morning when an animal needs you."
              : "Turn on to get a message on this phone when an animal needs you."}
          </p>
          {on && (
            <button type="button" onClick={test} disabled={pending} className={`${secondaryButton} mt-3`}>
              Send me a test
            </button>
          )}
          <p role="status" className="mt-2 min-h-7 text-base font-bold">
            {pending ? (
              <span className="text-muted">Please wait…</span>
            ) : message ? (
              <span className={message.tone === "ok" ? "text-brand-800" : "text-red-800"}>{message.text}</span>
            ) : null}
          </p>
        </div>
      )}
    </div>
  );
}

function Badge() {
  return (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-100 text-accent-900">
      <BellIcon />
    </span>
  );
}
