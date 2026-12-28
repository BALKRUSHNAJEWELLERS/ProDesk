"use client";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { setAccount } from "@/lib/account";
import { disconnectDevice } from "@/lib/push-client";
import { forgetDevice, unsentCount } from "@/pwa/offline";

export function LogoutButton({ userId }) {
  const [busy, setBusy] = useState(false);
  async function logout() {
    const unsent = await unsentCount(userId);
    if (
      unsent &&
      !window.confirm(
        `${unsent} ${unsent === 1 ? "change has" : "changes have"} not been sent yet and will be deleted from this device. Log out anyway?`,
      )
    )
      return;
    setBusy(true);
    await forgetDevice(userId).catch(() => {}); // nothing readable stays behind for the next person
    await disconnectDevice().catch(() => {}); // who must not get these notifications either
    const res = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    if (!res?.ok) {
      setBusy(false);
      return window.alert(
        "You are still logged in, because there is no connection to the server. The information kept on this device was removed. Connect to the internet and log out again.",
      );
    }
    setAccount(null);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload drops cached signed-in UI
    window.location.assign("/login");
  }
  return (
    <button
      type="button"
      onClick={logout}
      disabled={busy}
      className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-ink-300 px-2 text-sm sm:px-3 hover:bg-sky-100 disabled:opacity-50"
    >
      <LogOut className="size-4" aria-hidden />
      <span className="sr-only sm:not-sr-only">{busy ? "Signing out…" : "Log out"}</span>
    </button>
  );
}
