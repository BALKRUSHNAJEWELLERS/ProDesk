export function Faq({ items }) {
  return (
    <div className="space-y-3">
      {items.map((f) => (
        <details key={f.q} className="group rounded-card border border-ink-200 bg-white p-4 shadow-card">
          <summary className="cursor-pointer list-none font-medium text-navy-900 marker:hidden">
            <span className="flex items-center justify-between gap-4">
              {f.q}
              <span className="text-royal-600 transition-transform group-open:rotate-45" aria-hidden>
                +
              </span>
            </span>
          </summary>
          <p className="mt-2 text-sm text-ink-700">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
