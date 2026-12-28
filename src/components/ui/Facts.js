/** Label and value pairs. `items`: [[label, value]]; empty values show as "Not given". */
export function Facts({ items, className = "sm:grid-cols-2" }) {
  return (
    <dl className={`grid gap-4 text-sm ${className}`}>
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-ink-500">{label}</dt>
          <dd className="break-words">
            {value === null || value === undefined || value === "" ? (
              <span className="text-ink-500">Not given</span>
            ) : (
              value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
