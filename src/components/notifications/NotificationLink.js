"use client";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api-client";

/** Opens what a notification is about and marks it read on the way. */
export function NotificationLink({ id, href, unread, className, children }) {
  const router = useRouter();
  return (
    <a
      href={href}
      className={className}
      onClick={async (e) => {
        if (!unread || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        await api(`/api/notifications/${id}`, { method: "PATCH" }).catch(() => {});
        router.push(href);
        router.refresh(); // updates the count in the header
      }}
    >
      {children}
    </a>
  );
}
