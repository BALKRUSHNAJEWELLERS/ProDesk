"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  FileQuestion,
  FileText,
  Gauge,
  Inbox,
  Layers,
  LayoutDashboard,
  ListChecks,
  MessageCircle,
  MessagesSquare,
  ReceiptText,
  ScrollText,
  Settings,
  ShieldCheck,
  Tags,
  UserCheck,
  Users,
  UsersRound,
  Workflow,
} from "lucide-react";

// The icons that nav.js may name. One by one: importing the whole library sends all of its 1,500 icons to the browser.
export const icons = {
  BarChart3,
  Bell,
  Briefcase,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  FileQuestion,
  FileText,
  Gauge,
  Inbox,
  Layers,
  LayoutDashboard,
  ListChecks,
  MessageCircle,
  MessagesSquare,
  ReceiptText,
  ScrollText,
  Settings,
  ShieldCheck,
  Tags,
  UserCheck,
  Users,
  UsersRound,
  Workflow,
};

export const isActive = (path, { href, exact }) =>
  exact ? path === href : path === href || path.startsWith(href + "/");

/** items: [{ href, label, icon: "<lucide icon name>" }] (names, because functions cannot cross the server/client boundary) */
export function SidebarNav({ items }) {
  const path = usePathname();
  return (
    <nav aria-label="Primary" className="space-y-1">
      {items.map(({ href, label, icon, exact }) => {
        const Icon = icons[icon];
        const active = isActive(path, { href, exact });
        return (
          <Link
            key={href}
            href={href}
            // These pages depend on who is signed in, so a prefetch would run each of them on the server
            prefetch={false}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm md:py-2 font-medium transition-colors ${
              active ? "bg-royal-600 text-white" : "text-sky-200 hover:bg-navy-800 hover:text-white"
            }`}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
