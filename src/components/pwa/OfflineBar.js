"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CloudOff, RefreshCw, TriangleAlert } from "lucide-react";
import { startOffline, useOfflineState } from "@/pwa/offline";
import { setAccount } from "@/lib/account";

const changes = (n) => `${n} ${n === 1 ? "change" : "changes"}`;

/** Keeps the offline copy and the queue going on signed-in pages, and says so when there is something to say. */
export function OfflineBar({ userId, kind, workspaceId }) {
  const router = useRouter();
  const s = useOfflineState();
  useEffect(() => {
    setAccount(kind);
    return startOffline({ id: userId, kind, workspaceId }, { onSent: () => router.refresh() });
  }, [userId, kind, workspaceId, router]);

  const waiting = s.ops.filter((o) => o.state === "waiting").length;
  const stuck = s.ops.length - waiting;
  if (s.online && !stuck && !waiting) return null;
  const [Icon, text, tone] = stuck
    ? [TriangleAlert, `${changes(stuck)} could not be sent.`, "border-red-200 bg-red-50"]
    : !s.online
      ? [
          CloudOff,
          s.on
            ? `You are offline. ${waiting ? `${changes(waiting)} will be sent when you are back.` : "Changes to tasks, notes and uploads are kept and sent later."}`
            : "You are offline. Changes cannot be saved until you are connected again.",
          "border-amber-200 bg-amber-50",
        ]
      : [RefreshCw, `Sending ${changes(waiting)}…`, "border-sky-200 bg-sky-50"];
  return (
    <div
      role="status"
      className={`mb-6 flex items-center gap-3 rounded-card border p-3 text-sm text-ink-900 ${tone}`}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="flex-1">{text}</span>
      {s.on && (stuck > 0 || waiting > 0 || !s.online) && (
        // A full page load, so that the service worker can answer it without a connection
        <a href="/offline" className="shrink-0 font-medium text-royal-700 hover:underline">
          {stuck ? "Review" : "Open"}
        </a>
      )}
    </div>
  );
}
