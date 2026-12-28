"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { api } from "@/lib/api-client";
import { alertDesktop, deviceStatus, firstToSee } from "@/lib/push-client";

const EVERY_MS = 30_000;

/** Unread count in the header, kept up to date while the app is open; also raises desktop alerts. */
export function NotificationBell({ href, initial }) {
  const router = useRouter();
  const [count, setCount] = useState(initial);
  const known = useRef(null); // newest notification already on the server when the page opened

  // Reading something refreshes the page data, which brings a new starting count
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setCount(initial);
  }

  useEffect(() => {
    let timer,
      stopped = false;
    async function check() {
      clearTimeout(timer);
      try {
        const s = await api("/api/notifications/summary", { background: true });
        if (stopped) return;
        setCount(s.unreadCount);
        const newest = Math.max(0, ...s.items.map((n) => +new Date(n.createdAt)));
        if (known.current !== null && (document.visibilityState !== "visible" || !document.hasFocus()))
          for (const n of s.items.filter((n) => +new Date(n.createdAt) > known.current).reverse())
            if (firstToSee(n))
              await alertDesktop(n, () => {
                api(`/api/notifications/${n.id}`, { method: "PATCH" }).catch(() => {});
                if (n.link) router.push(n.link);
              });
        known.current = Math.max(known.current ?? 0, newest);
      } catch (e) {
        if (e.status === 401) return; // signed out: stop asking
      }
      if (!stopped) timer = setTimeout(check, EVERY_MS);
    }
    check();
    deviceStatus().catch(() => {}); // drops a push subscription that belongs to someone else
    const onShow = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [router]);

  return (
    <Link
      href={href}
      aria-label={count ? `Notifications, ${count} unread` : "Notifications"}
      className="relative grid size-9 place-items-center rounded-lg text-navy-900 hover:bg-sky-100"
    >
      <Bell className="size-5" aria-hidden />
      {count > 0 && (
        <span
          aria-hidden
          className="absolute -right-0.5 -top-0.5 min-w-4.5 rounded-full bg-danger px-1 text-center text-[11px] font-semibold leading-4.5 text-white"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
