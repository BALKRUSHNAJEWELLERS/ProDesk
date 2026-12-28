import Link from "next/link";

/** Numbered pager that preserves every active filter. Plain links, so it works without JavaScript. */
export function Pagination({ page, pageCount, values }) {
  if (pageCount <= 1) return null;
  const href = (n) => {
    const q = new URLSearchParams(values);
    if (n > 1) q.set("page", String(n));
    else q.delete("page");
    const s = q.toString();
    return s ? `/professionals?${s}` : "/professionals";
  };
  const nums = [...new Set([1, page - 1, page, page + 1, pageCount])]
    .filter((n) => n >= 1 && n <= pageCount)
    .sort((a, b) => a - b);
  const cell = "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-3 text-sm";
  return (
    <nav aria-label="Pagination" className="mt-8 flex flex-wrap items-center justify-center gap-2">
      {page > 1 && (
        <Link href={href(page - 1)} rel="prev" className={`${cell} border-ink-300 bg-white hover:bg-sky-100`}>
          Previous
        </Link>
      )}
      {nums.map((n, i) => (
        <span key={n} className="contents">
          {i > 0 && n - nums[i - 1] > 1 && <span aria-hidden>…</span>}
          <Link
            href={href(n)}
            aria-current={n === page ? "page" : undefined}
            className={`${cell} ${n === page ? "border-royal-600 bg-royal-600 text-white" : "border-ink-300 bg-white hover:bg-sky-100"}`}
          >
            {n}
          </Link>
        </span>
      ))}
      {page < pageCount && (
        <Link href={href(page + 1)} rel="next" className={`${cell} border-ink-300 bg-white hover:bg-sky-100`}>
          Next
        </Link>
      )}
    </nav>
  );
}
