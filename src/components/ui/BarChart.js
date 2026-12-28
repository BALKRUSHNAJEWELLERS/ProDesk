const nice = (max) => {
  const steps = [4, 8, 12, 20, 40, 60, 100, 200, 400, 1000, 2000, 4000, 10000, 100000, 1000000];
  return steps.find((s) => s >= max) ?? max;
};

/**
 * One series over time. `bars`: [{ key, label, value }] where `label` is the full wording ("12 Dec 2026").
 * Values show on hover or keyboard focus; the same numbers are in the table below the chart.
 */
export function BarChart({ bars, unitLabel, summary, valueHeader }) {
  const top = nice(Math.max(...bars.map((b) => b.value)));
  const last = bars.length - 1;
  const ticks = [...new Set([0, Math.round(last / 2), last])];
  return (
    <figure>
      <figcaption className="sr-only">{summary}</figcaption>
      <div className="grid grid-cols-[auto_1fr] gap-x-2 text-xs text-ink-500">
        <div className="flex h-40 flex-col justify-between text-right tabular-nums" aria-hidden>
          <span className="-translate-y-1/2">{top}</span>
          <span>{top / 2}</span>
          <span className="translate-y-1/2">0</span>
        </div>
        <ul className="relative flex h-40 items-end gap-0.5 border-b border-ink-300">
          <li aria-hidden className="pointer-events-none absolute inset-x-0 top-0 border-t border-ink-100" />
          <li
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-ink-100"
          />
          {bars.map((b, i) => (
            <li
              key={b.key}
              tabIndex={0}
              aria-label={`${b.label}: ${b.value}`}
              className="group relative flex h-full flex-1 items-end justify-center outline-none"
            >
              <span
                className="w-full max-w-6 rounded-t bg-royal-600 group-hover:bg-navy-900 group-focus:bg-navy-900"
                style={{ height: `${(b.value / top) * 100}%` }}
              />
              <span
                className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-lg bg-navy-900 px-2 py-1 text-white group-hover:block group-focus:block ${
                  i < last / 3 ? "left-0" : i > (last * 2) / 3 ? "right-0" : "left-1/2 -translate-x-1/2"
                }`}
              >
                <strong>{b.value}</strong> · {b.label}
              </span>
            </li>
          ))}
        </ul>
        <span />
        <div className="mt-1 flex justify-between" aria-hidden>
          {ticks.map((i) => (
            <span key={i}>{bars[i].label}</span>
          ))}
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-royal-700">Show as a table</summary>
        <table className="mt-2 w-full max-w-sm text-left">
          <thead className="text-xs text-ink-500">
            <tr>
              <th className="py-1 font-medium">{unitLabel}</th>
              <th className="py-1 text-right font-medium">{valueHeader}</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <tr key={b.key} className="border-t border-ink-100">
                <td className="py-1">{b.label}</td>
                <td className="py-1 text-right tabular-nums">{b.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
