"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useDesktop } from "@/lib/desktop";
import { deviceStatus, disableDevice, enableDevice } from "@/lib/push-client";

/** Notifications outside the app on this computer or phone: desktop alerts, plus push where available. */
export function DeviceAlerts() {
  const inApp = useDesktop();
  const [s, setS] = useState({ loading: true });
  const load = (promise) =>
    promise.then(
      (d) => setS({ ...d }),
      (e) => setS((old) => ({ ...old, loading: false, busy: false, error: e.message })),
    );
  useEffect(() => {
    load(deviceStatus());
  }, []);

  if (s.loading) return <p className="text-sm text-ink-500">Checking this device…</p>;
  if (!s.support && !s.error)
    return (
      <p className="text-sm text-ink-700">
        This browser cannot show notifications here. On an iPhone or iPad, add the app to your Home Screen
        first and open it from there.
      </p>
    );
  if (s.permission === "denied")
    return (
      <p className="text-sm text-ink-700">
        Notifications are blocked in this browser. Allow them for this site in the browser&apos;s settings,
        then reload this page.
      </p>
    );
  const click = (fn) => () => {
    setS((old) => ({ ...old, busy: true, error: null }));
    load(fn());
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-700" role="status">
        {!s.on
          ? "Off on this device."
          : s.push
            ? "On. You are alerted even when the app is closed."
            : inApp
              ? "On while the app is running, also in the tray."
              : "On while the app is open in a window or tab."}
      </p>
      {s.on ? (
        <Button type="button" size="sm" variant="secondary" disabled={s.busy} onClick={click(disableDevice)}>
          Turn off on this device
        </Button>
      ) : (
        <Button type="button" size="sm" disabled={s.busy} onClick={click(enableDevice)}>
          {s.busy ? "Waiting…" : "Turn on for this device"}
        </Button>
      )}
      {s.error && (
        <p role="alert" className="text-sm text-danger">
          {s.error}
        </p>
      )}
    </div>
  );
}
