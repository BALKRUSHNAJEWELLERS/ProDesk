"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { icons, isActive, SidebarNav } from "./SidebarNav";

const cell = "flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium";
const tone = (active) => (active ? "text-royal-700" : "text-ink-700");

/**
 * Navigation on phones: the most used pages within reach of the thumb, everything else under "More". The menu is
 * a native dialog, which gives focus trapping and Escape for free.
 */
export function MobileNav({ items }) {
  const ref = useRef(null);
  const path = usePathname();
  useEffect(() => ref.current?.close(), [path]); // following a link closes the menu
  const tabs = items.filter((i) => i.tab);
  return (
    <>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t border-ink-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {tabs.map((t) => {
          const Icon = icons[t.icon];
          const active = isActive(path, t);
          return (
            <Link
              key={t.href}
              href={t.href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              className={`${cell} ${tone(active)}`}
            >
              <Icon className="size-5" aria-hidden />
              {t.tab === true ? t.label : t.tab}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => ref.current?.showModal()}
          className={`${cell} ${tone(!tabs.some((t) => isActive(path, t)))}`}
        >
          <Menu className="size-5" aria-hidden />
          More
        </button>
      </nav>
      <dialog
        ref={ref}
        aria-label="Menu"
        onClick={(e) => e.target === ref.current && ref.current.close()}
        className="m-0 ml-auto h-dvh max-h-none w-72 max-w-[85vw] overflow-y-auto bg-navy-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))] backdrop:bg-navy-900/50"
      >
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="grid size-10 place-items-center rounded-lg text-white hover:bg-navy-800"
            aria-label="Close menu"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <SidebarNav items={items} />
      </dialog>
    </>
  );
}
