"use client";
import { useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { install, useInstall } from "@/pwa/install";
import { InstallSteps } from "./InstallSteps";

const KEY = "install-later";
const PAUSE_MS = 30 * 24 * 3600_000;
const paused = () => {
  try {
    return Date.now() - Number(localStorage.getItem(KEY) ?? 0) < PAUSE_MS;
  } catch {
    return true; // cannot remember a "no", so do not ask again and again
  }
};
const never = () => () => {};

/** Offers to install the app, on the overview page only. After "Not now" it stays away for a month; Settings always has it. */
export function InstallCard() {
  const how = useInstall();
  const later = useSyncExternalStore(never, paused, () => true);
  const overview = /^\/(client|pro)$/.test(usePathname());
  const [closed, setClosed] = useState(false);
  if (!overview || closed || later || (how !== "offer" && how !== "apple")) return null;
  const dismiss = () => {
    localStorage.setItem(KEY, String(Date.now()));
    setClosed(true);
  };
  return (
    <section
      aria-label="Install the app"
      className="mb-6 flex items-start gap-3 rounded-card border border-ink-200 bg-white p-4 shadow-card"
    >
      <Smartphone className="mt-0.5 size-5 shrink-0 text-royal-600" aria-hidden />
      <div className="min-w-0 flex-1 space-y-2 text-sm">
        <p className="font-medium text-navy-900">Install the app on this device</p>
        <p className="text-ink-700">
          Opens like any other app and keeps your lists readable without internet.
        </p>
        {how === "offer" ? (
          <Button size="sm" type="button" onClick={install}>
            Install
          </Button>
        ) : (
          <InstallSteps />
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Not now"
        className="-m-1 grid size-10 shrink-0 place-items-center rounded-lg text-ink-500 hover:bg-sky-100"
      >
        <X className="size-4" aria-hidden />
      </button>
    </section>
  );
}
