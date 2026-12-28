import Link from "next/link";

/** Tabs that are links, so each one has its own address. `items`: [{ id, label, href, count }]. */
export function LinkTabs({ items, active, label }) {
  return (
    <nav aria-label={label} className="mb-6 flex gap-1 overflow-x-auto border-b border-ink-200">
      {items.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          scroll={false}
          aria-current={t.id === active ? "page" : undefined}
          className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
            t.id === active
              ? "border-royal-600 text-royal-700"
              : "border-transparent text-ink-500 hover:text-ink-900"
          }`}
        >
          {t.label}
          {t.count ? (
            <span className="ml-1.5 rounded-full bg-ink-100 px-1.5 py-0.5 text-xs">{t.count}</span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
