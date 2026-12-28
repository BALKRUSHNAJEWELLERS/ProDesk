import { Logo } from "./Logo";
import { MobileNav } from "./MobileNav";
import { SidebarNav } from "./SidebarNav";

/** Authenticated workspace layout: navy sidebar on desktop, a bar at the bottom on phones. */
export function AppShell({ nav, title, actions, switcher, children }) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <aside className="hidden flex-col gap-8 bg-navy-900 p-4 md:flex">
        <Logo light href={nav[0].href} />
        <SidebarNav items={nav} />
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-ink-200 bg-white/90 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] backdrop-blur md:px-8">
          <div className="md:hidden">
            <Logo href={nav[0].href} />
          </div>
          <h1 className="hidden font-display text-xl md:block">{title}</h1>
          <div className="flex items-center gap-2">
            {switcher && <div className="hidden md:block">{switcher}</div>}
            {actions}
          </div>
        </header>
        {switcher && (
          <div className="border-b border-ink-200 bg-white px-4 py-2 md:hidden [&>span]:w-full">
            {switcher}
          </div>
        )}
        <main className="animate-rise p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] md:p-8">
          {children}
        </main>
      </div>
      <MobileNav items={nav} />
    </div>
  );
}
