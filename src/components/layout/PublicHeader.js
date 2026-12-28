import Link from "next/link";
import { Menu } from "lucide-react";
import { Logo } from "./Logo";
import { AccountLinks } from "./AccountLinks";

export const publicNav = [
  ["/professionals", "Find a professional"],
  ["/categories", "Categories"],
  ["/services", "Services"],
  ["/itr-filing", "ITR filing"],
  ["/for-professionals", "For professionals"],
];

export function PublicHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-ink-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Logo />
        <nav aria-label="Main" className="hidden gap-4 text-sm font-medium text-ink-700 lg:flex lg:gap-6">
          {publicNav.map(([href, label]) => (
            <Link key={href} href={href} className="hover:text-royal-700">
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <AccountLinks />
          {/* No-JS mobile menu: a native disclosure element */}
          <details className="relative lg:hidden">
            <summary
              className="grid size-9 cursor-pointer list-none place-items-center rounded-lg border border-ink-300 marker:hidden"
              aria-label="Menu"
            >
              <Menu className="size-5" aria-hidden />
            </summary>
            <nav
              aria-label="Mobile"
              className="absolute right-0 mt-2 w-60 rounded-card border border-ink-200 bg-white p-2 shadow-lg"
            >
              {[...publicNav, ["/login", "Log in"]].map(([href, label]) => (
                <Link key={href} href={href} className="block rounded-lg px-3 py-2 text-sm hover:bg-sky-100">
                  {label}
                </Link>
              ))}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
