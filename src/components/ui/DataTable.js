/**
 * Responsive table: a real table from md up, stacked labelled cards below.
 * columns: [{ key, header, render?(row) }]
 */
export function DataTable({ columns, rows, rowKey = "id", empty = "Nothing here yet." }) {
  if (!rows.length) return <p className="px-5 py-10 text-center text-sm text-ink-500">{empty}</p>;
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-ink-200 text-xs uppercase tracking-wide text-ink-500">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className="px-5 py-3 font-medium">
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {rows.map((r) => (
              <tr key={r[rowKey]} className="hover:bg-sky-50">
                {columns.map((c) => (
                  <td key={c.key} className="px-5 py-3">
                    {c.render ? c.render(r) : r[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-ink-100 md:hidden">
        {rows.map((r) => (
          <li key={r[rowKey]} className="space-y-1 px-5 py-3">
            {columns.map((c) => (
              <div key={c.key} className="flex justify-between gap-4 text-sm">
                <span className="text-ink-500">{c.header}</span>
                <span className="text-right">{c.render ? c.render(r) : r[c.key]}</span>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </>
  );
}
