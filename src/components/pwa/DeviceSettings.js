"use client";
import { useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useDesktop } from "@/lib/desktop";
import { fmtDateTime } from "@/lib/format";
import { install, useInstall } from "@/pwa/install";
import { chooseOffline, useOfflineState } from "@/pwa/offline";
import { canStore } from "@/pwa/vault";
import { InstallSteps } from "./InstallSteps";

/** Settings: install the app here, and whether information may be kept on this device. */
export function DeviceSettings({ userId }) {
  const inDesktopApp = useDesktop();
  const how = useInstall();
  const s = useOfflineState();
  const [busy, setBusy] = useState(false);
  if (inDesktopApp) return null; // the Windows app has its own installation and offline page

  async function toggle(e) {
    const on = e.target.checked;
    if (
      !on &&
      s.ops.length &&
      !window.confirm("Changes that have not been sent yet will be deleted from this device. Continue?")
    )
      return;
    setBusy(true);
    await chooseOffline(userId, on).catch(() => {});
    setBusy(false);
  }
  return (
    <Card id="device" className="max-w-3xl scroll-mt-20">
      <CardHeader title="App on this device" />
      <CardBody className="space-y-5 text-sm">
        <div className="space-y-2">
          <h4 className="font-sans font-semibold">Install</h4>
          {how === "installed" && <p className="text-ink-700">You are using the installed app.</p>}
          {how === "offer" && (
            <Button size="sm" type="button" onClick={install}>
              Install the app
            </Button>
          )}
          {how === "apple" && <InstallSteps />}
          {how === "none" && (
            <p className="text-ink-700">
              Look for “Install app” or “Add to Home screen” in your browser&apos;s menu. Chrome, Edge and
              Samsung Internet offer it; if it is missing, the app may be installed already.
            </p>
          )}
        </div>
        <div className="space-y-2 border-t border-ink-100 pt-5">
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={s.on}
              onChange={toggle}
              disabled={busy || !s.person || !canStore()}
              className="mt-0.5 size-5 shrink-0 accent-royal-600"
            />
            <span>
              <span className="font-medium text-ink-900">Use without internet</span>
              <span className="block text-ink-500">
                Keeps your lists, and changes you make offline, encrypted on this device. Files you open,
                messages and notes are never kept. Leave this off on a shared computer.
              </span>
            </span>
          </label>
          <p className="text-ink-500" role="status">
            {busy
              ? "One moment…"
              : s.on
                ? s.savedAt
                  ? `Last saved ${fmtDateTime(s.savedAt)}. Deleted after 3 days without a connection, when you log out, or when you switch this off.`
                  : "On."
                : ""}
          </p>
        </div>
      </CardBody>
    </Card>
  );
}
