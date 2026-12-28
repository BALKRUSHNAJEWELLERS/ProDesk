"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { desktop } from "@/lib/desktop";

const HOUR = 3600_000;

/**
 * On every page: registers the service worker, looks for new versions, and offers to load one. A new version
 * never takes over by itself, because reloading would throw away a half-filled form.
 */
export function PwaRoot() {
  const [waiting, setWaiting] = useState(null);
  const [busy, setBusy] = useState(false);
  const accepted = useRef(false);

  useEffect(() => {
    // The Windows app has its own updates and offline page. In development scripts change all the time.
    if (!("serviceWorker" in navigator) || desktop() || process.env.NODE_ENV === "development") return;
    const sw = navigator.serviceWorker;
    let registration,
      stopped = false,
      checked = Date.now();
    const offer = (worker) => !stopped && sw.controller && setWaiting(worker);
    const follow = () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => worker.state === "installed" && offer(worker));
    };
    const check = () => {
      if (document.visibilityState !== "visible" || Date.now() - checked < HOUR) return;
      checked = Date.now();
      registration?.update().catch(() => {});
    };
    const replaced = () => {
      if (accepted.current) window.location.reload();
    };
    sw.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((r) => {
        if (stopped) return;
        registration = r;
        if (r.waiting) offer(r.waiting);
        r.addEventListener("updatefound", follow);
      })
      .catch(() => {}); // without it the site still works, just not offline
    const timer = setInterval(check, 10 * 60_000);
    document.addEventListener("visibilitychange", check);
    sw.addEventListener("controllerchange", replaced);
    return () => {
      stopped = true;
      clearInterval(timer);
      registration?.removeEventListener("updatefound", follow);
      document.removeEventListener("visibilitychange", check);
      sw.removeEventListener("controllerchange", replaced);
    };
  }, []);

  if (!waiting) return null;
  const update = () => {
    setBusy(true);
    accepted.current = true;
    // Another tab may have switched to it already; then there is nothing to wait for
    if (waiting.state === "installed") waiting.postMessage("update-now");
    else window.location.reload();
  };
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md flex-wrap items-center justify-between gap-3 rounded-card bg-navy-900 p-4 text-sm text-white shadow-lg md:bottom-6"
    >
      <span>A new version is ready.</span>
      <span className="flex gap-2">
        <Button size="sm" variant="secondary" type="button" onClick={() => setWaiting(null)}>
          Later
        </Button>
        <Button size="sm" type="button" onClick={update} disabled={busy}>
          {busy ? "Updating…" : "Update now"}
        </Button>
      </span>
    </div>
  );
}
